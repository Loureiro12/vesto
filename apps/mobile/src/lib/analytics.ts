import * as Application from "expo-application";
import PostHog from "posthog-react-native";
import { Platform } from "react-native";

// PostHog: análise de uso do app (telas visitadas e ações principais), para
// entender onde as pessoas travam e o que fazem antes de assinar.
//
// Só liga em builds com EXPO_PUBLIC_POSTHOG_KEY definida (ver eas.json). Sem
// ela, como no desenvolvimento local e nos testes, tudo aqui é uma chamada sem
// efeito. A pessoa é identificada só pelo id da conta, o mesmo que o RevenueCat
// usa: nome, e-mail e textos digitados não vão nos eventos.
const KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";

type Properties = Record<string, string | number | boolean | null>;

let client: PostHog | null = null;
function posthog(): PostHog | null {
  if (!KEY || Platform.OS === "web") return null;
  try {
    client ??= new PostHog(KEY, {
      host: HOST,
      captureAppLifecycleEvents: true,
      // Gravação de sessão: mostra as telas como a pessoa vê, com os textos do
      // app e as imagens das peças. O que é dela sai coberto, marcado com
      // <Private> (ui/private.tsx): campos digitados, nome, e-mail, foto do
      // provador, prévias nela e referências enviadas. Campos de senha o SDK
      // cobre sozinho. Precisa do @posthog/react-native-plugin, que só existe
      // nos builds nativos; no Expo Go a gravação fica desligada sozinha.
      // Também tem de estar ligada no projeto do PostHog ("Record user
      // sessions"); se lá estiver marcado para cobrir todo texto ou toda
      // imagem, isso vale por cima do que está aqui.
      enableSessionReplay: true,
      sessionReplayConfig: {
        maskAllTextInputs: false,
        maskAllImages: false,
        maskAllSandboxedViews: true,
        // Os endereços das fotos levam um token de acesso, e o console pode
        // trazer dados da conta: nenhum dos dois vai junto da gravação.
        captureNetworkTelemetry: false,
        captureLog: false,
      },
    });
    return client;
  } catch {
    return null;
  }
}

/** Uma ação da pessoa no app. A análise nunca pode quebrar a ação em si. */
export function track(event: string, properties?: Properties): void {
  try {
    posthog()?.capture(event, properties);
  } catch {
    // Sem efeito.
  }
}

/** Tela aberta. O nome é o da rota, sem os ids: "look/[id]", nunca "look/123". */
export function trackScreen(name: string): void {
  try {
    void posthog()?.screen(name).catch(() => undefined);
  } catch {
    // Sem efeito.
  }
}

let identified: string | null = null;

/** Liga os eventos à conta logada; ao sair, o aparelho volta a ser anônimo. */
export function identifyAnalytics(userId: string | null): void {
  if (identified === userId) return;
  try {
    const ph = posthog();
    if (!ph) return;
    if (userId) ph.identify(userId, { plataforma: Platform.OS, versao_app: Application.nativeApplicationVersion });
    else if (identified !== null) ph.reset();
    identified = userId;
  } catch {
    // Sem efeito.
  }
}
