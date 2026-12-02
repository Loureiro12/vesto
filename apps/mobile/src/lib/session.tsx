import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { computeDna, normalizeName, type Affinities, type OnboardingAnswers, type Style } from "@vesto/domain";
import { clearOnboarding, loadOnboarding } from "./onboarding-store";
import { supabase } from "./supabase";

// Sessão e perfil. O app tem três estados: sem sessão (login e onboarding),
// com sessão mas sem perfil (falta salvar o onboarding) e pronto.

export type Profile = {
  first_name: string | null;
  goal: OnboardingAnswers["goal"] | null;
  routines: OnboardingAnswers["routines"];
  dress_code: OnboardingAnswers["dressCode"] | null;
  declared_style: OnboardingAnswers["declaredStyle"] | null;
  avoided_colors: string[];
  restrictions: OnboardingAnswers["restrictions"];
  quiz: OnboardingAnswers["quiz"];
  style_current: Affinities;
  style_desired: Affinities;
  primary_current: Style | null;
  primary_desired: Style | null;
  dna_conclusive: boolean;
  onboarding_completed_at: string | null;
};

const PROFILE_COLUMNS =
  "first_name,goal,routines,dress_code,declared_style,avoided_colors,restrictions,quiz,style_current,style_desired," +
  "primary_current,primary_desired,dna_conclusive,onboarding_completed_at";

export const profileKey = ["profile"] as const;

/**
 * Grava as respostas e o DNA calculado a partir delas. O nome só é gravado
 * quando informado, para uma edição do perfil não apagar o que já existe.
 */
export async function saveProfile(answers: OnboardingAnswers, name?: string | null): Promise<void> {
  const dna = computeDna(answers);
  const firstName = normalizeName(name);
  const { error } = await supabase.from("profiles").upsert({
    ...(firstName ? { first_name: firstName } : {}),
    goal: answers.goal,
    routines: answers.routines,
    dress_code: answers.dressCode,
    declared_style: answers.declaredStyle,
    avoided_colors: answers.avoidedColors,
    restrictions: answers.restrictions,
    quiz: answers.quiz,
    style_current: dna.current,
    style_desired: dna.desired,
    primary_current: dna.primaryCurrent,
    primary_desired: dna.primaryDesired,
    dna_conclusive: dna.conclusive,
    onboarding_completed_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

/** Troca o nome no perfil já existente. */
export async function updateName(name: string): Promise<void> {
  const firstName = normalizeName(name);
  if (!firstName) throw new Error("Digite o seu nome.");
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sua sessão expirou. Entre de novo.");
  const { error } = await supabase.from("profiles").update({ first_name: firstName }).eq("user_id", data.session.user.id);
  if (error) throw new Error(error.message);
}

export function profileToAnswers(profile: Profile): OnboardingAnswers | null {
  if (!profile.goal || !profile.dress_code || !profile.declared_style) return null;
  return {
    goal: profile.goal,
    routines: profile.routines,
    dressCode: profile.dress_code,
    declaredStyle: profile.declared_style,
    quiz: profile.quiz,
    avoidedColors: profile.avoided_colors,
    restrictions: profile.restrictions,
  };
}

// Na recuperação de senha, o código do e-mail já abre uma sessão, mas a senha
// nova ainda não foi gravada. Enquanto isso a sessão fica "em espera" e o app
// continua nas telas de entrada.
let held = false;
const holdListeners = new Set<() => void>();

export function holdSession(value: boolean): void {
  held = value;
  for (const listener of holdListeners) listener();
}

function useHeld(): boolean {
  return useSyncExternalStore(
    (listener) => {
      holdListeners.add(listener);
      return () => holdListeners.delete(listener);
    },
    () => held,
  );
}

type SessionState = {
  status: "loading" | "signedOut" | "needsOnboarding" | "ready" | "error";
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  retry: () => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const onHold = useHeld();

  useEffect(() => {
    void loadOnboarding();
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  const profile = useQuery({
    queryKey: [...profileKey, userId],
    enabled: userId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).maybeSingle<Profile>();
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const value = useMemo<SessionState>(() => {
    const base = {
      userId,
      email: session?.user.email ?? null,
      profile: profile.data ?? null,
      retry: () => void profile.refetch(),
      signOut: async () => {
        await supabase.auth.signOut();
        await clearOnboarding();
        client.clear();
      },
    };
    if (session === undefined) return { ...base, status: "loading" };
    if (session === null || onHold) return { ...base, status: "signedOut" };
    if (profile.isPending) return { ...base, status: "loading" };
    // Sem rede e sem cache do perfil: não dá para decidir entre onboarding e app.
    if (profile.isError && !profile.data) return { ...base, status: "error" };
    return { ...base, status: profile.data?.onboarding_completed_at ? "ready" : "needsOnboarding" };
  }, [session, userId, profile, client, onHold]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession precisa estar dentro de SessionProvider.");
  return value;
}

/** Perfil da pessoa logada. Só deve ser usado nas telas do grupo (app). */
export function useProfile(): Profile {
  const { profile } = useSession();
  if (!profile) throw new Error("Perfil indisponível fora da área logada.");
  return profile;
}
