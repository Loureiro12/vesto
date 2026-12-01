import { Text } from "react-native";
import { GoalStep, RoutineStep } from "@/features/onboarding";
import { ProfileEdit } from "@/features/profile-edit";
import { color, typography } from "@/ui/theme";

// Edição de objetivo e rotina (reusa as telas 03 e 04).
export default function EditGoal() {
  return (
    <ProfileEdit
      title="Objetivo e rotina"
      subtitle="O objetivo entra no seu DNA de estilo; a rotina ajuda a calibrar as sugestões."
      valid={(a) => Boolean(a.goal && a.dressCode && (a.routines?.length ?? 0) > 0)}
    >
      {(value, onChange) => (
        <>
          <GoalStep value={value} onChange={onChange} />
          <Text style={[typography.titleSection, { color: color.text.primary, marginTop: 10 }]}>Como é a sua semana?</Text>
          <RoutineStep value={value} onChange={onChange} />
        </>
      )}
    </ProfileEdit>
  );
}
