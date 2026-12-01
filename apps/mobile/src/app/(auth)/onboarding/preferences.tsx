import { router } from "expo-router";
import { PreferencesStep, StepShell } from "@/features/onboarding";
import { updateOnboarding, useOnboarding } from "@/lib/onboarding-store";
import { Button } from "@/ui/kit";

// Tela 07 (etapa 6, opcional).
export default function Preferences() {
  const draft = useOnboarding();
  return (
    <StepShell
      step={6}
      title="Algo que você evita?"
      subtitle="Opcional. Não vamos sugerir o que você marcar aqui."
      footer={
        <>
          <Button testID="onboarding-continue" label="Ver meu diagnóstico" onPress={() => router.push("/onboarding/dna")} />
          <Button
            variant="text"
            testID="onboarding-skip"
            label="Pular esta etapa"
            onPress={() => {
              updateOnboarding({ avoidedColors: [], restrictions: [] });
              router.push("/onboarding/dna");
            }}
          />
        </>
      }
    >
      <PreferencesStep value={draft} onChange={updateOnboarding} />
    </StepShell>
  );
}
