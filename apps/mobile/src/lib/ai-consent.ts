import { useSyncExternalStore } from "react";
import { AI_CONSENT_VERSION } from "@vesto/domain";
import { queryClient } from "./query";
import { supabase } from "./supabase";

// Permissão para enviar dados a serviços de IA de terceiros (App Store
// 5.1.2(i)). É pedida uma vez, antes do primeiro envio, e fica gravada no
// perfil. Toda chamada de IA passa por aqui (veja `invoke` em api.ts); as telas
// também perguntam antes de abrir a câmera ou a galeria.

export const aiConsentKey = ["ai-consent"] as const;

let pending: { promise: Promise<boolean>; answer: (accepted: boolean) => void } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Data da autorização na versão atual do texto, ou nulo. */
export async function readAiConsent(): Promise<string | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("ai_consent_at,ai_consent_version")
    .maybeSingle<{ ai_consent_at: string | null; ai_consent_version: string | null }>();
  if (error) throw new Error(error.message);
  return data?.ai_consent_version === AI_CONSENT_VERSION ? data.ai_consent_at : null;
}

export async function saveAiConsent(accepted: boolean): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sua sessão expirou. Entre de novo.");
  const at = accepted ? new Date().toISOString() : null;
  const { error } = await supabase
    .from("profiles")
    .update({ ai_consent_at: at, ai_consent_version: accepted ? AI_CONSENT_VERSION : null })
    .eq("user_id", data.session.user.id);
  if (error) throw new Error(error.message);
  queryClient.setQueryData(aiConsentKey, at);
}

/** Verdadeiro se já há permissão ou se o usuário acabou de dar. */
export async function ensureAiConsent(): Promise<boolean> {
  if (pending) return pending.promise;
  const current = await queryClient.fetchQuery({ queryKey: aiConsentKey, queryFn: readAiConsent, staleTime: Infinity });
  if (current) return true;
  // Outra chamada pode ter aberto o painel enquanto esta lia o banco.
  if (pending) return (pending as { promise: Promise<boolean> }).promise;
  let answer!: (accepted: boolean) => void;
  const promise = new Promise<boolean>((resolve) => (answer = resolve));
  pending = { promise, answer };
  emit();
  return promise;
}

export function answerAiConsent(accepted: boolean): void {
  const current = pending;
  pending = null;
  emit();
  current?.answer(accepted);
}

export function useAiConsentPending(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending !== null,
  );
}
