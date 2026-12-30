import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";
import { useSyncExternalStore } from "react";
import { Linking, Platform } from "react-native";
import { track } from "./analytics";
import { supabase } from "./supabase";

// Avaliação nas lojas. As regras da Apple e do Google não deixam o app pedir
// nota com um modal próprio nem perguntar "está gostando?" antes. Por isso o
// nosso painel (ui/look-celebration.tsx) só comemora o look escolhido, sem falar
// em nota, e o cartão oficial da loja abre depois dele. A loja decide se mostra
// o cartão e não conta ao app o que a pessoa fez.

/** A partir de quantos looks marcados como usados a comemoração aparece. */
const MIN_WORN = 2;
/** No máximo uma vez a cada 4 meses por conta. */
const INTERVAL_MS = 120 * 24 * 60 * 60 * 1000;
/** Depois de um erro, de um limite ou de uma oferta, não é hora de comemorar. */
const SETBACK_MS = 10 * 60 * 1000;

const FLAG = "review_asked_at";
const askedKey = (userId: string) => `vestory.review.asked:${userId}`;

export type Celebration = {
  name: string;
  worn: number;
  /** Caminhos das fotos das peças. */
  upper?: string;
  lower?: string;
  feet?: string;
  /** Todas as peças já têm o recorte sem fundo. */
  cutouts: boolean;
};

type State = { look: Celebration | null; visible: boolean };
let state: State = { look: null, visible: false };
const listeners = new Set<() => void>();

function set(next: State): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export function useCelebration(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

let setbackAt = 0;
/** Chamado quando algo dá errado ou o app oferece o Premium: adia a comemoração. */
export function noteSetback(): void {
  setbackAt = Date.now();
}
const hadSetback = () => Date.now() - setbackAt < SETBACK_MS;

/** Chamado depois de "Vou usar este". Abre a comemoração quando for a hora. */
export async function celebrateLook(look: Celebration): Promise<void> {
  if (look.worn < MIN_WORN || hadSetback()) return;
  try {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return;
    // A data fica no aparelho e na conta, para não repetir ao trocar de celular.
    const dates = [await AsyncStorage.getItem(askedKey(user.id)), user.user_metadata?.[FLAG] as string | undefined];
    const last = Math.max(0, ...dates.map((date) => (date ? Date.parse(date) || 0 : 0)));
    if (Date.now() - last < INTERVAL_MS) return;
    const now = new Date().toISOString();
    await AsyncStorage.setItem(askedKey(user.id), now);
    set({ look, visible: true });
    track("comemoracao_look", { looks_usados: look.worn });
    await supabase.auth.updateUser({ data: { [FLAG]: now } });
  } catch {
    // A comemoração nunca atrapalha o uso do app.
  }
}

/** Espera o painel descer: o cartão da loja não abre por cima de outro modal. */
const CLOSE_MS = 700;

export function closeCelebration(proceed: boolean): void {
  if (!state.visible) return;
  set({ ...state, visible: false });
  if (proceed) setTimeout(() => void requestStoreReview(), CLOSE_MS);
}

async function requestStoreReview(): Promise<void> {
  try {
    // Falso no TestFlight e em aparelhos sem a loja: segue sem avisar nada.
    if (!(await StoreReview.isAvailableAsync())) return;
    await StoreReview.requestReview();
    track("avaliacao_pedida");
  } catch {
    // Sem cartão, a pessoa continua de onde estava.
  }
}

const STORE_LINKS =
  Platform.OS === "ios"
    ? ["itms-apps://apps.apple.com/app/id6841213807?action=write-review", "https://apps.apple.com/app/id6841213807?action=write-review"]
    : ["market://details?id=br.com.appvesto&showAllReviews=true", "https://play.google.com/store/apps/details?id=br.com.appvesto&showAllReviews=true"];

export const STORE_NAME = Platform.OS === "ios" ? "na App Store" : "no Google Play";

/** "Avaliar" no Perfil: abre a página da loja, porque ali o cartão poderia não aparecer. */
export async function openStoreReviewPage(): Promise<void> {
  track("avaliar_na_loja");
  for (const link of STORE_LINKS) {
    try {
      await Linking.openURL(link);
      return;
    } catch {
      // Sem o app da loja, tenta o endereço no navegador.
    }
  }
  throw new Error("Não foi possível abrir a loja agora.");
}
