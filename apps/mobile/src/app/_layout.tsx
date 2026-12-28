import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useFonts } from "expo-font";
import { Stack, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { trackScreen } from "@/lib/analytics";
import { startMeta } from "@/lib/meta";
import { shareAdIdentifiers } from "@/lib/purchases";
import { startPush } from "@/lib/push";
import { persistOptions, queryClient, shouldPersist } from "@/lib/query";
import { SessionProvider, useSession } from "@/lib/session";
import { AiConsentSheet } from "@/ui/ai-consent";
import { AberturaAnimada } from "@/ui/AberturaAnimada";
import { Button, Centered } from "@/ui/kit";
import { lightScreen } from "@/ui/status-bar";
import { color, typography } from "@/ui/theme";

// A splash nativa (tela 00a) fica até as fontes e a sessão carregarem.
void SplashScreen.preventAutoHideAsync();

// A abertura animada (tela 00b) toca só na abertura a frio: o estado mora fora
// dos componentes para não repetir se a árvore for remontada.
let openingPlayed = false;

function Routes() {
  const { status, retry, signOut } = useSession();
  // Nome da tela para a análise de uso: a rota sem os grupos, como "look/[id]".
  const screen = useSegments().filter((segment) => !segment.startsWith("(")).join("/") || "inicio";
  useEffect(() => {
    if (status !== "loading" && status !== "error") trackScreen(screen);
  }, [screen, status]);
  if (status === "loading") return null;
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
    <Stack screenOptions={{ ...lightScreen, headerShown: false, contentStyle: { backgroundColor: color.background.primary } }}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!ready}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

function App({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { status } = useSession();
  const [opening, setOpening] = useState(!openingPlayed);
  const ready = fontsLoaded && status !== "loading";
  return (
    <View style={{ flex: 1, backgroundColor: color.background.primary }}>
      {fontsLoaded && <Routes />}
      {fontsLoaded && <AiConsentSheet />}
      {opening && (
        <AberturaAnimada
          start={ready}
          onShown={() => void SplashScreen.hideAsync()}
          onDone={() => {
            openingPlayed = true;
            setOpening(false);
            // Depois da abertura, para os pedidos do sistema não cobrirem a animação:
            // primeiro o de notificações, depois o de rastreamento do iOS.
            void startPush().finally(() => startMeta().then(shareAdIdentifiers));
          }}
        />
      )}
    </View>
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
          ...persistOptions,
          dehydrateOptions: { shouldDehydrateQuery: (query) => query.state.status === "success" && shouldPersist(query.queryKey) },
        }}
      >
        <StatusBar style="dark" />
        <SessionProvider>
          <App fontsLoaded={fontsLoaded} />
        </SessionProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
