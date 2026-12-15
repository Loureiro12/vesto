import { Tabs } from "expo-router/js-tabs";
import { TabIcon, type TabIconName } from "@/ui/icons";
import { color, size, typography } from "@/ui/theme";

// Barra inferior com as cinco abas do design.

const icon = (name: TabIconName) =>
  function Icon({ focused }: { focused: boolean }) {
    return <TabIcon name={name} focused={focused} />;
  };

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.brand.primary,
        tabBarInactiveTintColor: color.text.tertiary,
        tabBarLabelStyle: { fontFamily: typography.tag.fontFamily, fontSize: 11, marginTop: 4 },
        tabBarStyle: { backgroundColor: color.background.surface, borderTopColor: color.border.default, height: size.tabBar, paddingTop: 8 },
        sceneStyle: { backgroundColor: color.background.primary },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Início", tabBarIcon: icon("home"), tabBarButtonTestID: "tab-home" }} />
      <Tabs.Screen name="wardrobe" options={{ title: "Roupas", tabBarIcon: icon("wardrobe"), tabBarButtonTestID: "tab-wardrobe" }} />
      <Tabs.Screen name="looks" options={{ title: "Looks", tabBarIcon: icon("looks"), tabBarButtonTestID: "tab-looks" }} />
      <Tabs.Screen name="evolution" options={{ title: "Evolução", tabBarIcon: icon("evolution"), tabBarButtonTestID: "tab-evolution" }} />
      <Tabs.Screen name="profile" options={{ title: "Perfil", tabBarIcon: icon("profile"), tabBarButtonTestID: "tab-profile" }} />
    </Tabs>
  );
}
