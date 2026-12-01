import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator } from "react-native";
import { QuizStep, StepShell } from "@/features/onboarding";
import { profileKey, profileToAnswers, saveProfile, useProfile } from "@/lib/session";
import { Button, Centered, InfoBox } from "@/ui/kit";
import { color } from "@/ui/theme";

// "Refazer o teste" a partir do DNA no perfil: grava as respostas novas e
// recalcula o diagnóstico.
export default function RetakeQuiz() {
  const profile = useProfile();
  const client = useQueryClient();
  const [seed] = useState(() => Date.now() % 2147483647);
  const [state, setState] = useState<"quiz" | "saving" | "error">("quiz");
  const answers = profileToAnswers(profile);

  const save = async (quiz: Parameters<Parameters<typeof QuizStep>[0]["onDone"]>[0]) => {
    if (!answers) return;
    setState("saving");
    try {
      await saveProfile({ ...answers, quiz });
      await client.invalidateQueries({ queryKey: profileKey });
      router.back();
    } catch {
      setState("error");
    }
  };

  return (
    <StepShell step={null} title="E este visual?" footer={state === "error" ? <Button label="Voltar" onPress={() => router.back()} /> : null}>
      {state === "quiz" && <QuizStep seed={seed} onDone={save} />}
      {state === "saving" && (
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      )}
      {state === "error" && <InfoBox tone="error">Não foi possível salvar o novo teste. Seu DNA anterior continua valendo.</InfoBox>}
    </StepShell>
  );
}
