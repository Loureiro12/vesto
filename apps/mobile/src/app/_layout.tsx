import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { queryClient } from "@/lib/query";
import { ensureSession } from "@/lib/supabase";
import { Button, Centered } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  const [session, setSession] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSession("loading");
    ensureSession().then(
      () => !cancelled && setSession("ready"),
      () => !cancelled && setSession("error"),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        {!fontsLoaded || session === "loading" ? (
          <Centered>
            <ActivityIndicator color={color.brand.primary} />
          </Centered>
        ) : session === "error" ? (
          <Centered>
            <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Sem conexão com o servidor</Text>
            <Text style={[typography.bodyMd, { color: color.text.secondary, textAlign: "center" }]}>
              Confira se o Supabase está rodando e se EXPO_PUBLIC_SUPABASE_URL aponta para ele.
            </Text>
            <Button label="Tentar de novo" onPress={() => setAttempt((n) => n + 1)} style={{ alignSelf: "stretch" }} />
          </Centered>
        ) : (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background.primary } }} />
        )}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
