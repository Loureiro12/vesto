import { PreferencesStep } from "@/features/onboarding";
import { ProfileEdit } from "@/features/profile-edit";

// Edição de preferências e restrições (reusa a tela 07).
export default function EditPreferences() {
  return (
    <ProfileEdit title="Preferências e restrições" subtitle="Não vamos sugerir o que você marcar aqui." valid={() => true}>
      {(value, onChange) => <PreferencesStep value={value} onChange={onChange} />}
    </ProfileEdit>
  );
}
