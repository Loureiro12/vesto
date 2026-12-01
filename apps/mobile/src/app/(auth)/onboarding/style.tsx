import { router } from "expo-router";
import { DeclaredStyleStep, StepShell } from "@/features/onboarding";
import { updateOnboarding, useOnboarding } from "@/lib/onboarding-store";
import { Button } from "@/ui/kit";

// Tela 05 (etapa 4).
export default function DeclaredStyle() {
  const draft = useOnboarding();
  return (
    <StepShell
      step={4}
      title="Como você se veste hoje?"
      subtitle="Não precisa saber o nome do estilo. Escolha o que mais parece com você."
      footer={
        <Button
          testID="onboarding-continue"
          label="Continuar"
          disabled={!draft.declaredStyle}
          onPress={() => {
            // Nova rodada do teste a cada passagem por aqui.
            updateOnboarding({ quizSeed: Date.now() % 2147483647, quiz: undefined });
            router.push("/onboarding/quiz");
          }}
        />
      }
    >
      <DeclaredStyleStep value={draft} onChange={updateOnboarding} />
    </StepShell>
  );
}
