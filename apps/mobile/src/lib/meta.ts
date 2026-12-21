import { NativeModules, Platform } from "react-native";

// SDK da Meta (Facebook): mede instalações e eventos do app para os anúncios.
//
// Só existe em builds com EXPO_PUBLIC_META_APP_ID e EXPO_PUBLIC_META_CLIENT_TOKEN
// definidos (ver app.config.js). Sem eles, e no Expo Go, que não traz o código
// nativo do SDK, tudo aqui vira uma chamada sem efeito.
const configured = Boolean(process.env.EXPO_PUBLIC_META_APP_ID && process.env.EXPO_PUBLIC_META_CLIENT_TOKEN);

type Sdk = typeof import("react-native-fbsdk-next");

function loadSdk(): Sdk | null {
  if (!configured || Platform.OS === "web" || !NativeModules.FBSettings) return null;
  try {
    // Carregado sob demanda: importar o pacote sem o módulo nativo quebraria o Expo Go.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("react-native-fbsdk-next") as Sdk;
  } catch {
    return null;
  }
}

let started: Promise<Sdk | null> | null = null;

/**
 * Liga o SDK. No iOS, antes pede a permissão de rastreamento (ATT): o
 * identificador de publicidade só é usado se a pessoa permitir. Sem a
 * permissão, os eventos seguem para a Meta sem identificar o aparelho.
 * Chamar mais de uma vez não repete o pedido.
 */
export function startMeta(): Promise<Sdk | null> {
  started ??= (async () => {
    const sdk = loadSdk();
    if (!sdk) return null;
    try {
      let tracking = true;
      if (Platform.OS === "ios") {
        const { requestTrackingPermissionsAsync } = await import("expo-tracking-transparency");
        tracking = (await requestTrackingPermissionsAsync()).granted;
      }
      sdk.Settings.initializeSDK();
      sdk.Settings.setAdvertiserIDCollectionEnabled(tracking);
      if (Platform.OS === "ios") await sdk.Settings.setAdvertiserTrackingEnabled(tracking);
      return sdk;
    } catch {
      return null;
    }
  })();
  return started;
}

/**
 * Identificador anônimo que a Meta dá a esta instalação, ou nulo se o SDK ainda
 * não foi ligado. Não liga o SDK, para não adiantar o pedido de rastreamento.
 */
export async function metaAnonymousId(): Promise<string | null> {
  try {
    const sdk = await (started ?? null);
    return sdk ? await sdk.AppEventsLogger.getAnonymousID() : null;
  } catch {
    return null;
  }
}

/** Conta criada: evento padrão "Complete Registration" da Meta. */
export function logRegistration(method: string): void {
  void startMeta().then((sdk) => {
    if (!sdk) return;
    const { AppEventsLogger } = sdk;
    AppEventsLogger.logEvent(AppEventsLogger.AppEvents.CompletedRegistration, {
      [AppEventsLogger.AppEventParams.RegistrationMethod]: method,
    });
  });
}
