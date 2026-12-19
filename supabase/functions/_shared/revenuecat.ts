import type { SupabaseClient } from "@supabase/supabase-js";
import { creditPurchases, subscriptionState, type RevenueCatSubscriber, type SubscriptionState } from "@vesto/domain";

// Conferência da assinatura no RevenueCat. Tanto o aviso (webhook) quanto o
// app, logo depois da compra, chamam syncSubscriber: ela lê o estado atual do
// cliente na API do RevenueCat e grava em subscriptions e nos créditos. Ler o
// estado inteiro, em vez de interpretar cada tipo de aviso, é o que a
// documentação do RevenueCat recomenda, e deixa a operação repetível.
//
// O id do cliente no RevenueCat é o id do usuário no Supabase (o app faz
// Purchases.logIn com ele).

export { isUserId } from "@vesto/domain";

export class RevenueCatError extends Error {}

async function fetchSubscriber(userId: string): Promise<RevenueCatSubscriber> {
  const key = Deno.env.get("REVENUECAT_SECRET_KEY");
  if (!key) throw new RevenueCatError("REVENUECAT_SECRET_KEY não está definida.");
  const base = Deno.env.get("REVENUECAT_BASE_URL") ?? "https://api.revenuecat.com";
  const response = await fetch(`${base}/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new RevenueCatError(`RevenueCat respondeu ${response.status}.`);
  return (await response.json()) as RevenueCatSubscriber;
}

/**
 * Lê o cliente no RevenueCat e grava assinatura e créditos. Só chame com o id
 * de um usuário que existe: a consulta cria o cliente no RevenueCat se ele
 * ainda não existir. A cortesia dada pelo painel (courtesy_until) não é tocada.
 */
export async function syncSubscriber(admin: SupabaseClient, userId: string): Promise<SubscriptionState> {
  const body = await fetchSubscriber(userId);
  const state = subscriptionState(body);
  const { error } = await admin.from("subscriptions").upsert({ user_id: userId, ...state }, { onConflict: "user_id" });
  if (error) throw error;

  const purchases = creditPurchases(body);
  if (purchases.length > 0) {
    // ref é único: a transação já creditada é ignorada.
    const { error: creditError } = await admin
      .from("tryon_credit_ledger")
      .upsert(
        purchases.map((purchase) => ({ user_id: userId, reason: "PURCHASE", ...purchase })),
        { onConflict: "ref", ignoreDuplicates: true },
      );
    if (creditError) throw creditError;
  }
  return state;
}
