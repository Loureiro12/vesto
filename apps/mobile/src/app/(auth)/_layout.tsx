import { Stack } from "expo-router";
import { lightScreen } from "@/ui/status-bar";
import { color } from "@/ui/theme";

export default function GroupLayout() {
  return <Stack screenOptions={{ ...lightScreen, headerShown: false, contentStyle: { backgroundColor: color.background.primary } }} />;
}
