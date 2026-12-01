import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import type { OnboardingAnswers } from "@vesto/domain";
import { profileKey, profileToAnswers, saveProfile, useProfile } from "@/lib/session";
import { StepShell, type Answers } from "@/features/onboarding";
import { Button, InfoBox } from "@/ui/kit";

/**
 * Edição, pelo perfil, das mesmas etapas do onboarding. Salvar recalcula o DNA
 * com as respostas novas.
 */
export function ProfileEdit({
  title,
  subtitle,
  valid,
  children,
}: {
  title: string;
  subtitle?: string;
  valid: (answers: Answers) => boolean;
  children: (value: Answers, onChange: (changes: Answers) => void) => ReactNode;
}) {
  const profile = useProfile();
  const client = useQueryClient();
  const [value, setValue] = useState<Answers>(() => profileToAnswers(profile) ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveProfile(value as OnboardingAnswers);
      await client.invalidateQueries({ queryKey: profileKey });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
      setBusy(false);
    }
  };

  return (
    <StepShell
      step={null}
      title={title}
      subtitle={subtitle}
      footer={
        <>
          {error && <InfoBox tone="error">{error}</InfoBox>}
          <Button testID="profile-save" label="Salvar" onPress={save} loading={busy} disabled={!valid(value)} />
        </>
      }
    >
      {children(value, (changes) => setValue((current) => ({ ...current, ...changes })))}
    </StepShell>
  );
}
