import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useSegments } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import { useLooks, usePlanUsage } from "./api";
import { purchasesAvailable, useStore } from "./purchases";
import { noteSetback } from "./review";
import { useSession } from "./session";
import { supabase } from "./supabase";

// Oferta do primeiro acesso: a tela do Premium que abre uma única vez por
// conta, depois do primeiro look: antes dele a pessoa ainda não viu o que o
// app faz. Quem entra numa conta que já tem looks a vê logo depois do login.
//
// O login deixa a oferta pendente no aparelho; a área logada a abre assim que
// souber que a conta está no Grátis, que já tem um look e que a loja tem planos à venda. Sem loja
// (sem rede, por exemplo) ela continua pendente para a próxima abertura.
//
// Ao abrir, a conta é marcada nos metadados do usuário, para a tela não voltar
// em outro aparelho nem depois de reinstalar. A marca também fica no aparelho,
// para o caso de o servidor não responder.

const FLAG = "first_offer_seen_at";
const pendingKey = "vestory.first-offer.pending";
const seenKey = (userId: string) => `vestory.first-offer.seen:${userId}`;

/** Conta com a oferta pendente. undefined enquanto o aparelho ainda não respondeu. */
let pending: string | null | undefined;
/** Conta que viu a oferta desde que o app foi aberto. */
let shownTo: string | null = null;
/** Login em andamento: ele termina voltando para o Início, o que fecharia a oferta. */
let held = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

function setPending(value: string | null): void {
  pending = value;
  emit();
}

export function holdFirstOffer(value: boolean): void {
  held = value;
  emit();
}

void AsyncStorage.getItem(pendingKey).then(
  (value) => pending === undefined && setPending(value),
  () => pending === undefined && setPending(null),
);

/** Chamado a cada login ou cadastro concluído: só vale para quem nunca viu a oferta. */
export async function queueFirstOffer(): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user || user.user_metadata?.[FLAG] || (await AsyncStorage.getItem(seenKey(user.id)))) return;
    setPending(user.id);
    await AsyncStorage.setItem(pendingKey, user.id);
  } catch {
    // A oferta nunca atrapalha o login.
  }
}

async function clearPending(): Promise<void> {
  setPending(null);
  await AsyncStorage.removeItem(pendingKey).catch(() => undefined);
}

async function markSeen(userId: string): Promise<void> {
  const now = new Date().toISOString();
  shownTo = userId;
  await Promise.all([AsyncStorage.setItem(seenKey(userId), now).catch(() => undefined), clearPending()]);
  await supabase.auth.updateUser({ data: { [FLAG]: now } }).catch(() => undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const usePending = () => useSyncExternalStore(subscribe, () => pending);
export const useLoginRunning = () => useSyncExternalStore(subscribe, () => held);

/**
 * Verdadeiro quando a oferta vai abrir ou já abriu desde que o app foi aberto:
 * o aviso de limite próximo fica para a próxima vez, para não vir logo em seguida.
 */
export function useFirstOfferTurn(): boolean {
  const { userId } = useSession();
  const waiting = usePending();
  return userId !== null && purchasesAvailable() && (waiting === userId || shownTo === userId);
}

/** Abre a oferta sobre as abas, quando estiver pendente. Mora no layout da área logada. */
export function FirstOfferGate() {
  const { userId } = useSession();
  const waiting = usePending() === userId && userId !== null && purchasesAvailable();
  const loginRunning = useLoginRunning();
  const usage = usePlanUsage();
  const hasLook = (useLooks().data?.length ?? 0) > 0;
  const store = useStore(waiting);
  // Só sobre as abas: não interrompe quem já foi para a câmera ou outra tela.
  const onTabs = (useSegments() as string[]).includes("(tabs)");
  // O plano guardado em disco pode estar velho: espera a conferência com o servidor.
  const plan = usage.isFetching ? undefined : usage.data?.plan;
  const onSale = Boolean(store.data?.annual ?? store.data?.monthly);

  useEffect(() => {
    if (!waiting || !userId || !plan) return;
    if (plan === "PREMIUM") {
      void clearPending();
      return;
    }
    if (!hasLook || !onSale || !onTabs || loginRunning) return;
    void markSeen(userId);
    noteSetback();
    router.push("/first-offer");
  }, [waiting, userId, plan, hasLook, onSale, onTabs, loginRunning]);

  return null;
}
