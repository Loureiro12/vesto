import { Stack } from "expo-router";
import { FirstOfferGate } from "@/lib/first-offer";
import { LookCelebration } from "@/ui/look-celebration";
import { PaywallHost } from "@/ui/paywall-host";
import { FirstStepsProvider } from "@/lib/first-steps";
import { FirstLookGate } from "@/lib/landing";
import { darkScreen, lightScreen } from "@/ui/status-bar";
import { color } from "@/ui/theme";

export default function GroupLayout() {
  return (
    <FirstStepsProvider>
    <Stack screenOptions={{ ...lightScreen, headerShown: false, contentStyle: { backgroundColor: color.background.primary } }}>
      <Stack.Screen
        name="capture"
        options={{ contentStyle: { backgroundColor: color.dark.background }, ...darkScreen }}
      />
      <Stack.Screen
        name="premium-welcome"
        options={{ contentStyle: { backgroundColor: color.dark.background }, ...darkScreen, gestureEnabled: false }}
      />
      <Stack.Screen
        name="first-offer"
        options={{ contentStyle: { backgroundColor: color.brand.primary }, ...darkScreen, animation: "slide_from_bottom", gestureEnabled: false }}
      />
    </Stack>
    <FirstLookGate />
    <FirstOfferGate />
    <PaywallHost />
    <LookCelebration />
    </FirstStepsProvider>
  );
}
