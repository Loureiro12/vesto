import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { DnaSummary, StepShell, dnaOf } from "@/features/onboarding";
import { landOnFirstLook } from "@/lib/landing";
import { completeAnswers, updateOnboarding, useOnboarding } from "@/lib/onboarding-store";
import { profileKey, saveProfile, useSession } from "@/lib/session";
import { Button, InfoBox } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Tela 08 (etapa 7). O diagnóstico é calculado no aparelho, antes da conta.
export default function Dna() {
  const draft = useOnboarding();
  const { status } = useSession();
  const client = useQueryClient();
  const answers = completeAnswers(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedIn = status === "needsOnboarding";

  const retake = () => {
    updateOnboarding({ quizSeed: Date.now() % 2147483647, quiz: undefined });
    router.replace("/onboarding/quiz");
  };

  // Quem já entrou com uma conta sem perfil salva direto, sem a etapa 8.
  const save = async () => {
    if (!answers) return;
    setBusy(true);
    setError(null);
    try {
      await saveProfile(answers, draft.name);
      landOnFirstLook();
      await client.invalidateQueries({ queryKey: profileKey });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepShell
      step={7}
      title=""
      footer={
        <>
          {error && <InfoBox tone="error">{error}</InfoBox>}
          {signedIn ? (
            <Button testID="dna-save" label="Salvar e continuar" onPress={save} loading={busy} disabled={!answers} />
          ) : (
            <Button testID="dna-create-account" label="Criar conta e salvar" onPress={() => router.push("/signup")} disabled={!answers} />
          )}
          <Button variant="text" label="Refazer o teste" onPress={retake} disabled={busy} />
        </>
      }
    >
      {answers ? (
        <DnaSummary dna={dnaOf(answers)} />
      ) : (
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          Falta concluir as etapas anteriores para montar o diagnóstico.
        </Text>
      )}
    </StepShell>
  );
}
