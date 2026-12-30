import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import type { PlanUsage } from "@vesto/domain";
import type { Store } from "./purchases";
import { queryClient } from "./query";
import { noteSetback } from "./review";
import { supabase } from "./supabase";

// Painel de assinatura e créditos: um só para o app inteiro (PaywallHost, no
// layout da área logada). Qualquer tela pede o que mostrar por aqui, e o painel
// troca de conteúdo sem fechar: dois modais seguidos brigam no iOS.

/** Chave da consulta do plano e do uso do mês (usePlanUsage). */
export const planKey = ["plan"] as const;

export type PlanChoice = "annual" | "monthly";
export type LimitKind = "GENERATION" | "WISH_ANALYSIS";

export type PaywallView =
  /** Limite mensal atingido: assinatura no Grátis, aviso de quando volta no Premium. */
  | { name: "limit"; kind: LimitKind }
  /** Provador: de onde sai a prévia ou, quando tudo acabou, como continuar. */
  | { name: "tryon"; onGenerate: () => void }
  /** Pacotes de créditos do provador. */
  | { name: "credits" }
  /** Preço menor para quem desistiu de assinar. */
  | { name: "exit"; plan: PlanChoice };

type State = { id: number; view: PaywallView | null; visible: boolean };

let state: State = { id: 0, view: null, visible: false };
const listeners = new Set<() => void>();

function set(next: State): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export const openPaywall = (view: PaywallView): void => {
  noteSetback();
  set({ id: state.id + 1, view, visible: true });
};
/** O conteúdo continua montado enquanto o painel desce. */
export const closePaywall = (): void => set({ ...state, visible: false });

export function usePaywall(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

const monthName = (date: Date) => date.toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });

/** Mês corrente e o dia em que a cota volta ("1º de janeiro"), no fuso do servidor (UTC). */
export function quotaPeriod(now = new Date()): { month: string; renewal: string } {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { month: monthName(now), renewal: `1º de ${monthName(next)}` };
}

// Oferta para quem desiste. Vale a oferta "desistencia" do RevenueCat: sem ela,
// nada aparece. Volta no máximo uma vez por mês, para o desconto não virar o
// preço normal de quem fecha a tela.
const EXIT_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;
const exitKey = (userId: string) => `vestory.exit-offer.${userId}`;

/** Abre a oferta de desistência do plano que a pessoa estava vendo. Devolve false quando não há o que oferecer. */
export async function offerExit(plan: PlanChoice): Promise<boolean> {
  try {
    if (!queryClient.getQueryData<Store>(["store"])?.exit?.[plan]) return false;
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return false;
    const last = Number(await AsyncStorage.getItem(exitKey(userId))) || 0;
    if (Date.now() - last < EXIT_INTERVAL_MS) return false;
    // Quem assinou nesse meio-tempo não recebe desconto.
    if (queryClient.getQueryData<PlanUsage>(planKey)?.plan !== "FREE") return false;
    await AsyncStorage.setItem(exitKey(userId), String(Date.now()));
    openPaywall({ name: "exit", plan });
    return true;
  } catch {
    return false;
  }
}

/** Abre o painel de limite e devolve true quando o uso do mês acabou. Sem o uso carregado, quem decide é o servidor. */
export function blockedByLimit(usage: PlanUsage | undefined, kind: LimitKind): boolean {
  if (!usage) return false;
  const limit = kind === "GENERATION" ? usage.limits.generationsPerMonth : usage.limits.wishAnalysesPerMonth;
  if (usage.used[kind] < limit) return false;
  openPaywall({ name: "limit", kind });
  return true;
}
