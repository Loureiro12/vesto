import { describe, expect, it } from "vitest";
import { PLAN_LIMITS, type RevenueCatSubscriber, creditPurchases, effectivePlan, isUserId, monthlyLimit, subscriptionState, tryonAllowance } from "./index.ts";

const NOW = new Date("2026-12-20T12:00:00Z");
const FUTURE = "2027-01-20T12:00:00Z";
const PAST = "2026-12-01T12:00:00Z";

describe("effectivePlan", () => {
  const row = (plan: "FREE" | "PREMIUM", period_ends_at: string | null, courtesy_until: string | null = null) => ({ plan, period_ends_at, courtesy_until });

  it("é Grátis sem assinatura ou com o período vencido", () => {
    expect(effectivePlan(null, NOW)).toBe("FREE");
    expect(effectivePlan(row("PREMIUM", PAST), NOW)).toBe("FREE");
    expect(effectivePlan(row("FREE", FUTURE), NOW)).toBe("FREE");
  });

  it("é Premium até o fim do período pago", () => {
    expect(effectivePlan(row("PREMIUM", FUTURE), NOW)).toBe("PREMIUM");
    expect(effectivePlan(row("PREMIUM", null), NOW)).toBe("PREMIUM");
  });

  it("a cortesia vale mesmo sem assinatura, e só até a data", () => {
    expect(effectivePlan(row("FREE", null, FUTURE), NOW)).toBe("PREMIUM");
    expect(effectivePlan(row("FREE", null, PAST), NOW)).toBe("FREE");
  });
});

describe("limites", () => {
  it("o Premium nunca tem menos que o Grátis", () => {
    for (const kind of ["CLASSIFICATION", "GENERATION", "WISH_ANALYSIS", "STORE_SEARCH", "WARDROBE_ANALYSIS"] as const) {
      expect(monthlyLimit("PREMIUM", kind)).toBeGreaterThan(monthlyLimit("FREE", kind));
    }
    expect(PLAN_LIMITS.FREE.items).toBe(40);
    expect(PLAN_LIMITS.PREMIUM.items).toBeNull();
    expect(monthlyLimit("FREE", "CLASSIFICATION")).toBe(30);
    expect(monthlyLimit("PREMIUM", "CLASSIFICATION")).toBe(Infinity);
  });
});

describe("tryonAllowance", () => {
  it("Grátis: degustação uma vez na vida, depois só com crédito", () => {
    expect(tryonAllowance("FREE", { usedThisMonth: 0, usedEver: 1, credits: 0 })).toMatchObject({ allowed: true, source: "TRIAL", included: { used: 1, limit: 2 } });
    expect(tryonAllowance("FREE", { usedThisMonth: 0, usedEver: 2, credits: 0 })).toMatchObject({ allowed: false, source: null });
    expect(tryonAllowance("FREE", { usedThisMonth: 0, usedEver: 9, credits: 3 })).toMatchObject({ allowed: true, source: "CREDIT", included: { used: 2, limit: 2 } });
  });

  it("Premium: cota do mês antes dos créditos", () => {
    expect(tryonAllowance("PREMIUM", { usedThisMonth: 9, usedEver: 50, credits: 5 })).toMatchObject({ allowed: true, source: "QUOTA" });
    expect(tryonAllowance("PREMIUM", { usedThisMonth: 10, usedEver: 50, credits: 5 })).toMatchObject({ allowed: true, source: "CREDIT" });
    expect(tryonAllowance("PREMIUM", { usedThisMonth: 10, usedEver: 50, credits: 0 })).toMatchObject({ allowed: false });
  });
});

describe("subscriptionState", () => {
  const body = (entitlement: object | null, subscription: object = {}): RevenueCatSubscriber => ({
    subscriber: {
      entitlements: entitlement ? { premium: { product_identifier: "vestory_premium_mensal", expires_date: null, ...entitlement } } : {},
      subscriptions: { vestory_premium_mensal: { expires_date: null, store: "app_store", is_sandbox: false, period_type: "normal", ...subscription } },
    },
  });

  it("sem o direito premium é Grátis", () => {
    expect(subscriptionState(body(null), NOW)).toMatchObject({ plan: "FREE", status: "EXPIRED", will_renew: false });
  });

  it("assinatura em dia", () => {
    expect(subscriptionState(body({ expires_date: FUTURE }), NOW)).toEqual({
      plan: "PREMIUM",
      status: "ACTIVE",
      product_id: "vestory_premium_mensal",
      store: "app_store",
      period_ends_at: FUTURE,
      will_renew: true,
      sandbox: false,
    });
  });

  it("teste grátis, cancelada e vencida", () => {
    expect(subscriptionState(body({ expires_date: FUTURE }, { period_type: "trial" }), NOW).status).toBe("TRIAL");
    expect(subscriptionState(body({ expires_date: FUTURE }, { unsubscribe_detected_at: PAST }), NOW)).toMatchObject({
      plan: "PREMIUM",
      status: "CANCELLED",
      will_renew: false,
    });
    expect(subscriptionState(body({ expires_date: PAST }), NOW)).toMatchObject({ plan: "FREE", status: "EXPIRED" });
  });

  it("problema de cobrança mantém o Premium durante a carência", () => {
    const state = subscriptionState(body({ expires_date: PAST, grace_period_expires_date: FUTURE }, { billing_issues_detected_at: PAST }), NOW);
    expect(state).toMatchObject({ plan: "PREMIUM", status: "GRACE", period_ends_at: FUTURE, will_renew: false });
  });

  it("reembolso tira o Premium", () => {
    expect(subscriptionState(body({ expires_date: FUTURE }, { refunded_at: PAST }), NOW).plan).toBe("FREE");
  });

  it("acha a assinatura do Google Play pelo id antes dos dois-pontos", () => {
    const state = subscriptionState(
      {
        subscriber: {
          entitlements: { premium: { product_identifier: "vestory_premium", expires_date: FUTURE } },
          subscriptions: { "vestory_premium:mensal": { expires_date: FUTURE, store: "play_store", is_sandbox: true } },
        },
      },
      NOW,
    );
    expect(state).toMatchObject({ plan: "PREMIUM", store: "play_store", sandbox: true });
  });
});

describe("creditPurchases", () => {
  it("credita cada transação de pacote conhecido e ignora o resto", () => {
    const purchases = creditPurchases({
      subscriber: {
        non_subscriptions: {
          vestory_provador_10: [{ id: "a1" }, { id: "a2" }],
          vestory_provador_30: [{ id: "b1" }],
          outro_produto: [{ id: "c1" }],
        },
      },
    });
    expect(purchases).toEqual([
      { ref: "rc:a1", delta: 10 },
      { ref: "rc:a2", delta: 10 },
      { ref: "rc:b1", delta: 30 },
    ]);
  });
});

describe("isUserId", () => {
  it("só aceita uuid", () => {
    expect(isUserId("4bedb450-8ef2-11e9-b475-0800200c9a66")).toBe(true);
    expect(isUserId("$RCAnonymousID:abc")).toBe(false);
    expect(isUserId(undefined)).toBe(false);
  });
});
