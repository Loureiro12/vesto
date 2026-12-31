import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useCallback } from "react";
import { normalizeName } from "@vesto/domain";
import { holdFirstOffer, queueFirstOffer } from "./first-offer";
import { landOnFirstLook } from "./landing";
import { track } from "./analytics";
import { logRegistration } from "./meta";
import { completeAnswers, getOnboarding } from "./onboarding-store";
import { profileKey, saveProfile } from "./session";
import { supabase } from "./supabase";

/** Nome digitado no cadastro ou, no login social, o que o provedor informou. */
async function resolveName(): Promise<string | null> {
  const typed = normalizeName(getOnboarding().name);
  if (typed) return typed;
  const { data } = await supabase.auth.getUser();
  const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
  const candidate = [meta.given_name, meta.full_name, meta.name].find((v): v is string => typeof v === "string" && v.trim() !== "");
  return normalizeName(candidate);
}

/**
 * O que acontece depois de qualquer login bem-sucedido (senha, código, Apple
 * ou Google): se o onboarding foi respondido neste aparelho, as respostas são
 * sincronizadas; depois o app decide sozinho entre a área logada e o onboarding.
 */
export function useFinishAuth() {
  const client = useQueryClient();
  return useCallback(async () => {
    holdFirstOffer(true);
    void queueFirstOffer();
    const answers = completeAnswers(getOnboarding());
    const name = await resolveName().catch(() => null);
    try {
      if (answers) {
        landOnFirstLook();
        await saveProfile(answers, name);
        // Respostas do onboarding recém-salvas: é uma conta nova.
        const { data } = await supabase.auth.getUser();
        logRegistration(data.user?.app_metadata.provider ?? "email");
        track("conta_criada", { metodo: data.user?.app_metadata.provider ?? "email" });
      } else if (name) {
        // Conta que já tinha perfil, mas ainda sem nome: preenche sem sobrescrever.
        await supabase.from("profiles").update({ first_name: name }).is("first_name", null);
      }
    } catch {
      // A tela inicial refaz a sincronização com as respostas locais.
    }
    try {
      await client.invalidateQueries({ queryKey: profileKey });
      router.dismissTo("/");
    } finally {
      holdFirstOffer(false);
    }
  }, [client]);
}
