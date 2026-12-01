import { router } from "expo-router";
import { GoalStep, StepShell } from "@/features/onboarding";
import { updateOnboarding, useOnboarding } from "@/lib/onboarding-store";
import { Button } from "@/ui/kit";

// Tela 03 (etapa 2). Nenhuma opção vem marcada.
export default function Goal() {
  const draft = useOnboarding();
  return (
    <StepShell
      step={2}
      title="O que você mais quer melhorar?"
      subtitle="Escolha o objetivo principal. Você pode mudar depois."
      footer={<Button testID="onboarding-continue" label="Continuar" disabled={!draft.goal} onPress={() => router.push("/onboarding/routine")} />}
    >
      <GoalStep value={draft} onChange={updateOnboarding} />
    </StepShell>
  );
}
