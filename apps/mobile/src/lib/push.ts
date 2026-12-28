import * as Application from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import { supabase } from "./supabase";

// Notificações (push). O app pede a permissão logo depois da abertura, antes
// mesmo de existir conta, e registra o aparelho no servidor: é assim que o
// painel consegue avisar quem baixou o app e ainda não criou conta.
//
// No Expo Go não há push (o token depende do app instalado de verdade), então
// tudo aqui vira chamada sem efeito, e a biblioteca nem é carregada.

type Sdk = typeof import("expo-notifications");

const supported =
  (Platform.OS === "ios" || Platform.OS === "android") && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

let sdk: Sdk | null | undefined;

function loadSdk(): Sdk | null {
  if (sdk !== undefined) return sdk;
  sdk = null;
  if (!supported) return sdk;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require("expo-notifications") as Sdk;
    // Com o app aberto, a notificação aparece como faixa no topo, sem som.
    loaded.setNotificationHandler({
      handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
    });
    sdk = loaded;
  } catch {
    sdk = null;
  }
  return sdk;
}

async function allowed(notifications: Sdk): Promise<boolean> {
  const granted = (status: Awaited<ReturnType<Sdk["getPermissionsAsync"]>>) =>
    status.granted || status.ios?.status === notifications.IosAuthorizationStatus.PROVISIONAL;
  const current = await notifications.getPermissionsAsync();
  if (granted(current)) return true;
  // Quem já recusou não é perguntado de novo a cada abertura.
  if (!current.canAskAgain) return false;
  return granted(await notifications.requestPermissionsAsync());
}

let token: string | null = null;
let started: Promise<void> | null = null;

async function register(): Promise<void> {
  if (!token) return;
  const { error } = await supabase.rpc("register_push_device", {
    p_token: token,
    p_platform: Platform.OS === "ios" ? "IOS" : "ANDROID",
    p_app_version: Application.nativeApplicationVersion,
  });
  if (error) throw error;
}

/**
 * Pede a permissão de notificações e registra o aparelho. Nunca falha: sem
 * permissão, sem rede ou sem as credenciais de push no build, o app segue
 * igual e tenta de novo na próxima abertura.
 */
export function startPush(): Promise<void> {
  started ??= (async () => {
    const notifications = loadSdk();
    if (!notifications) return;
    try {
      // No Android 13 ou superior, o pedido do sistema só aparece depois de existir um canal.
      if (Platform.OS === "android") {
        await notifications.setNotificationChannelAsync("default", {
          name: "Avisos do Vestory",
          importance: notifications.AndroidImportance.DEFAULT,
        });
      }
      if (!(await allowed(notifications))) return;
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) return;
      token = (await notifications.getExpoPushTokenAsync({ projectId })).data;
      await register();
    } catch {
      // Segue sem notificações nesta abertura.
    }
  })();
  return started;
}

/**
 * Atualiza de quem é o aparelho quando alguém entra ou sai da conta. Só age
 * depois de o aparelho já ter sido registrado nesta abertura.
 */
export async function syncPush(): Promise<void> {
  try {
    await register();
  } catch {
    // Tenta de novo na próxima abertura.
  }
}
