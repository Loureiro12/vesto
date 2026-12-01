import { router } from "expo-router";
import { QuizStep, StepShell } from "@/features/onboarding";
import { updateOnboarding, useOnboarding } from "@/lib/onboarding-store";

// Tela 06 (etapa 5). Cada resposta avança; ao terminar, segue para as preferências.
export default function Quiz() {
  const draft = useOnboarding();
  return (
    <StepShell step={5} title="E este visual?" footer={null}>
      <QuizStep
        seed={draft.quizSeed ?? 1}
        onDone={(quiz) => {
          updateOnboarding({ quiz });
          router.replace("/onboarding/preferences");
        }}
      />
    </StepShell>
  );
}
