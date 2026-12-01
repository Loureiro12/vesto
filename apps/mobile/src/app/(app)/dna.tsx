import { router } from "expo-router";
import { DnaSummary, StepShell } from "@/features/onboarding";
import { useProfile } from "@/lib/session";
import { Button } from "@/ui/kit";

// Tela 08 aberta pelo perfil, sem a barra de progresso.
export default function Dna() {
  const profile = useProfile();
  return (
    <StepShell
      step={null}
      title=""
      footer={<Button variant="secondary" testID="dna-retake" label="Refazer o teste" onPress={() => router.push("/profile/quiz")} />}
    >
      <DnaSummary
        dna={{
          current: profile.style_current,
          desired: profile.style_desired,
          primaryCurrent: profile.primary_current,
          primaryDesired: profile.primary_desired,
          conclusive: profile.dna_conclusive,
        }}
      />
    </StepShell>
  );
}
