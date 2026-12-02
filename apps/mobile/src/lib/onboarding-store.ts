import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { OnboardingAnswersSchema, type OnboardingAnswers } from "@vesto/domain";

// Respostas do onboarding. Ficam só no aparelho até a conta existir (etapa 8)
// e sobrevivem a fechar o app no meio do caminho.

export type OnboardingDraft = Partial<OnboardingAnswers> & {
  /** Semente do sorteio das imagens, para o teste continuar igual ao reabrir. */
  quizSeed?: number;
  /** Nome digitado no cadastro, ou vindo do login com Apple ou Google. */
  name?: string;
};

const KEY = "vesto.onboarding.v1";
let draft: OnboardingDraft = {};
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export async function loadOnboarding(): Promise<void> {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) draft = JSON.parse(raw) as OnboardingDraft;
  } catch {
    draft = {};
  }
  loaded = true;
  emit();
}

export function updateOnboarding(changes: OnboardingDraft): void {
  draft = { ...draft, ...changes };
  emit();
  void AsyncStorage.setItem(KEY, JSON.stringify(draft));
}

export async function clearOnboarding(): Promise<void> {
  draft = {};
  emit();
  await AsyncStorage.removeItem(KEY);
}

export function getOnboarding(): OnboardingDraft {
  return draft;
}

/** Respostas completas e válidas, ou null se ainda falta alguma etapa obrigatória. */
export function completeAnswers(value: OnboardingDraft = draft): OnboardingAnswers | null {
  const parsed = OnboardingAnswersSchema.safeParse({
    routines: [],
    avoidedColors: [],
    restrictions: [],
    ...value,
  });
  return parsed.success && parsed.data.quiz.length > 0 ? parsed.data : null;
}

export function useOnboarding(): OnboardingDraft {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => draft,
  );
}
