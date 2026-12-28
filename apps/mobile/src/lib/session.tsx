import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Application from "expo-application";
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Platform } from "react-native";
import { computeDna, normalizeName, type Affinities, type OnboardingAnswers, type Style } from "@vesto/domain";
import { identifyAnalytics } from "./analytics";
import { redeemPendingReferral } from "./referral";
import { identifyBuyer } from "./purchases";
import { syncPush } from "./push";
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

/** Tempo máximo que a abertura espera pela sessão antes de avisar que está sem conexão. */
const SESSION_TIMEOUT_MS = 6000;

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

  // Com uma sessão guardada e o servidor fora do ar (ou o aparelho sem rede), o
  // cliente fica tentando renovar o token por dezenas de segundos antes de
  // responder. A abertura não espera por isso: passado o limite, o app mostra
  // "sem conexão" com a opção de tentar de novo.
  const [stalled, setStalled] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void loadOnboarding();
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setStalled(false);
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setStalled(false);
    const timer = setTimeout(() => !cancelled && setStalled(true), SESSION_TIMEOUT_MS);
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      clearTimeout(timer);
      setStalled(false);
      setSession(data.session);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [attempt]);

  const userId = session?.user.id ?? null;
  // As compras são sempre de um usuário logado: o SDK é ligado com o id dele.
  const anonymous = session?.user.is_anonymous ?? false;
  // Enquanto a sessão ainda carrega, não há o que identificar nem apagar na análise de uso.
  const sessionLoaded = session !== undefined;
  useEffect(() => {
    void identifyBuyer(userId);
    if (sessionLoaded) identifyAnalytics(userId);
    // Liga o aparelho à conta que entrou, ou desliga de quem saiu, para as notificações.
    if (sessionLoaded) void syncPush();
    // Código de indicação guardado no aparelho antes de a conta existir.
    if (userId && !anonymous) void redeemPendingReferral();
    // Informa ao painel de qual aparelho é a conta (iPhone ou Android). Se falhar, tenta no próximo login.
    if (userId && (Platform.OS === "ios" || Platform.OS === "android")) {
      void supabase
        .rpc("report_platform", { p_platform: Platform.OS === "ios" ? "IOS" : "ANDROID", p_app_version: Application.nativeApplicationVersion })
        .then(() => undefined, () => undefined);
    }
  }, [userId, anonymous, sessionLoaded]);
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
      retry: () => {
        if (session === undefined) setAttempt((n) => n + 1);
        else void profile.refetch();
      },
      signOut: async () => {
        // Sem rede, o encerramento no servidor falha; a sessão deste aparelho
        // é apagada de qualquer forma.
        const { error } = await supabase.auth.signOut();
        if (error) await supabase.auth.signOut({ scope: "local" });
        setSession(null);
        await clearOnboarding();
        client.clear();
      },
    };
    if (session === undefined) return { ...base, status: stalled ? "error" : "loading" };
    if (session === null || onHold) return { ...base, status: "signedOut" };
    // Sem conexão a consulta fica em espera; sem perfil guardado, não há o que mostrar.
    if (profile.isPending && profile.isPaused) return { ...base, status: "error" };
    if (profile.isPending) return { ...base, status: "loading" };
    // Sem rede e sem cache do perfil: não dá para decidir entre onboarding e app.
    if (profile.isError && !profile.data) return { ...base, status: "error" };
    return { ...base, status: profile.data?.onboarding_completed_at ? "ready" : "needsOnboarding" };
  }, [session, userId, profile, client, onHold, stalled]);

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
