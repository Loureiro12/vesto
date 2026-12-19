import { BILLING, type PlanId, type SubscriptionStatus } from "./plans.ts";

// Leitura da resposta do RevenueCat (GET /v1/subscribers/{id}). Fica aqui, sem
// rede nem banco, para poder ser testada; quem chama a API e grava é
// supabase/functions/_shared/revenuecat.ts.

type Entitlement = {
  expires_date: string | null;
  grace_period_expires_date?: string | null;
  product_identifier: string;
};
type Subscription = {
  expires_date: string | null;
  store?: string;
  is_sandbox?: boolean;
  period_type?: string;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
  refunded_at?: string | null;
};
type NonSubscription = { id: string; is_sandbox?: boolean };
export type RevenueCatSubscriber = {
  subscriber?: {
    entitlements?: Record<string, Entitlement>;
    subscriptions?: Record<string, Subscription>;
    non_subscriptions?: Record<string, NonSubscription[]>;
  };
};

export type SubscriptionState = {
  plan: PlanId;
  status: SubscriptionStatus;
  product_id: string | null;
  store: string | null;
  period_ends_at: string | null;
  will_renew: boolean;
  sandbox: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUserId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

const later = (a: string | null | undefined, b: string | null | undefined): string | null => {
  if (!a) return b ?? null;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
};

/** Traduz a resposta do RevenueCat para a linha de subscriptions. */
export function subscriptionState(body: RevenueCatSubscriber, now = new Date()): SubscriptionState {
  const entitlement = body.subscriber?.entitlements?.[BILLING.entitlement];
  if (!entitlement) {
    return { plan: "FREE", status: "EXPIRED", product_id: null, store: null, period_ends_at: null, will_renew: false, sandbox: false };
  }
  const subscriptions = body.subscriber?.subscriptions ?? {};
  const product = entitlement.product_identifier;
  // No Google Play o produto pode vir como "assinatura:plano".
  const subscription = subscriptions[product] ?? Object.entries(subscriptions).find(([id]) => id.split(":")[0] === product.split(":")[0])?.[1];

  const inGrace = Boolean(entitlement.grace_period_expires_date) && new Date(entitlement.grace_period_expires_date!).getTime() > now.getTime();
  // Sem data de fim, o direito não vence (compra vitalícia ou promocional).
  const endsAt = entitlement.expires_date === null ? null : later(entitlement.expires_date, entitlement.grace_period_expires_date);
  const active = !subscription?.refunded_at && (endsAt === null || new Date(endsAt).getTime() > now.getTime());
  const cancelled = Boolean(subscription?.unsubscribe_detected_at);
  const billingIssue = Boolean(subscription?.billing_issues_detected_at);

  let status: SubscriptionStatus = "ACTIVE";
  if (!active) status = "EXPIRED";
  else if (billingIssue && inGrace) status = "GRACE";
  else if (cancelled) status = "CANCELLED";
  else if (subscription?.period_type === "trial") status = "TRIAL";

  return {
    plan: active ? "PREMIUM" : "FREE",
    status,
    product_id: product,
    store: subscription?.store ?? null,
    period_ends_at: endsAt,
    will_renew: active && !cancelled && !billingIssue,
    sandbox: subscription?.is_sandbox ?? false,
  };
}

/** Compras de créditos do provador: uma entrada por transação da loja. */
export function creditPurchases(body: RevenueCatSubscriber): { ref: string; delta: number }[] {
  return Object.entries(body.subscriber?.non_subscriptions ?? {}).flatMap(([product, purchases]) => {
    const credits = BILLING.creditPacks[product.split(":")[0]!];
    return credits ? purchases.map((purchase) => ({ ref: `rc:${purchase.id}`, delta: credits })) : [];
  });
}

