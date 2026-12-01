import { router } from "expo-router";
import { RoutineStep, StepShell } from "@/features/onboarding";
import { updateOnboarding, useOnboarding } from "@/lib/onboarding-store";
import { Button } from "@/ui/kit";

// Tela 04 (etapa 3).
export default function Routine() {
  const draft = useOnboarding();
  const ready = (draft.routines?.length ?? 0) > 0 && Boolean(draft.dressCode);
  return (
    <StepShell
      step={3}
      title="Como é a sua semana?"
      subtitle="Marque o que faz parte da sua rotina."
      footer={<Button testID="onboarding-continue" label="Continuar" disabled={!ready} onPress={() => router.push("/onboarding/style")} />}
    >
      <RoutineStep value={draft} onChange={updateOnboarding} />
    </StepShell>
  );
}
