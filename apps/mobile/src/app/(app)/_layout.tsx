import Constants, { ExecutionEnvironment } from "expo-constants";
import { Stack } from "expo-router";
import { TourProvider } from "@/lib/tour";
import { color } from "@/ui/theme";

// No app instalado quem manda na barra de status é a tela nativa, então a tela
// escura precisa pedir os ícones claros aqui. No Expo Go é o contrário: a
// opção não é aceita e quem resolve é o <StatusBar> da própria tela.
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export default function GroupLayout() {
  return (
    <TourProvider>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background.primary } }}>
      <Stack.Screen
        name="capture"
        options={{ contentStyle: { backgroundColor: color.dark.background }, ...(inExpoGo ? {} : { statusBarStyle: "light" as const }) }}
      />
    </Stack>
    </TourProvider>
  );
}
