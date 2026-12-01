import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { persister, queryClient, shouldPersist } from "@/lib/query";
import { SessionProvider, useSession } from "@/lib/session";
import { Button, Centered } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

function Routes() {
  const { status, retry, signOut } = useSession();
  if (status === "loading") {
    return (
      <Centered>
        <ActivityIndicator color={color.brand.primary} />
      </Centered>
    );
  }
  if (status === "error") {
    return (
      <Centered>
        <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Sem conexão com o servidor</Text>
        <Text style={[typography.bodyMd, { color: color.text.secondary, textAlign: "center" }]}>
          Não conseguimos carregar o seu perfil. Verifique a internet e tente de novo.
        </Text>
        <Button label="Tentar de novo" onPress={retry} style={{ alignSelf: "stretch" }} />
        <Button variant="text" label="Sair" onPress={() => void signOut()} />
      </Centered>
    );
  }
  const ready = status === "ready";
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background.primary } }}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!ready}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister,
          maxAge: 7 * 24 * 60 * 60 * 1000,
          dehydrateOptions: { shouldDehydrateQuery: (query) => query.state.status === "success" && shouldPersist(query.queryKey) },
        }}
      >
        <StatusBar style="dark" />
        {fontsLoaded ? (
          <SessionProvider>
            <Routes />
          </SessionProvider>
        ) : (
          <Centered>
            <ActivityIndicator color={color.brand.primary} />
          </Centered>
        )}
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
