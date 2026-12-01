import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useCallback } from "react";
import { landOnWardrobe } from "./landing";
import { completeAnswers, getOnboarding } from "./onboarding-store";
import { profileKey, saveProfile } from "./session";

/**
 * O que acontece depois de qualquer login bem-sucedido (senha, código, Apple
 * ou Google): se o onboarding foi respondido neste aparelho, as respostas são
 * sincronizadas; depois o app decide sozinho entre a área logada e o onboarding.
 */
export function useFinishAuth() {
  const client = useQueryClient();
  return useCallback(async () => {
    const answers = completeAnswers(getOnboarding());
    if (answers) {
      landOnWardrobe();
      try {
        await saveProfile(answers);
      } catch {
        // A tela inicial refaz a sincronização com as respostas locais.
      }
    }
    await client.invalidateQueries({ queryKey: profileKey });
    router.dismissTo("/");
  }, [client]);
}
