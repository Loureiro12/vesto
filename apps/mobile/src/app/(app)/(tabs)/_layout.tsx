import { Tabs } from "expo-router/js-tabs";
import { Text, type ColorValue } from "react-native";
import { color, size, typography } from "@/ui/theme";

// Barra inferior com as cinco abas do design.

const icon = (glyph: string) =>
  function TabIcon({ color: tint }: { color: ColorValue }) {
    return <Text style={{ fontSize: 22, lineHeight: 26, color: tint }}>{glyph}</Text>;
  };

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.text.primary,
        tabBarInactiveTintColor: color.text.secondary,
        tabBarLabelStyle: { fontFamily: typography.tag.fontFamily, fontSize: 11 },
        tabBarStyle: { backgroundColor: color.background.surface, borderTopColor: color.border.default, height: size.tabBar },
        sceneStyle: { backgroundColor: color.background.primary },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Início", tabBarIcon: icon("⌂"), tabBarButtonTestID: "tab-home" }} />
      <Tabs.Screen name="wardrobe" options={{ title: "Roupas", tabBarIcon: icon("◫"), tabBarButtonTestID: "tab-wardrobe" }} />
      <Tabs.Screen name="looks" options={{ title: "Looks", tabBarIcon: icon("✦"), tabBarButtonTestID: "tab-looks" }} />
      <Tabs.Screen name="evolution" options={{ title: "Evolução", tabBarIcon: icon("↗"), tabBarButtonTestID: "tab-evolution" }} />
      <Tabs.Screen name="profile" options={{ title: "Perfil", tabBarIcon: icon("◉"), tabBarButtonTestID: "tab-profile" }} />
    </Tabs>
  );
}
