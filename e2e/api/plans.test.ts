import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { PLAN_LIMITS, type AnalyzeWishResponse, type ApiError } from "@vesto/domain";
import { TestUser, adminClient, functionsUrl } from "./client.ts";

// Planos: limite mensal por plano, tabelas que o usuário não pode escrever e
// o aviso do RevenueCat.
//
// A parte do RevenueCat precisa de um RevenueCat de mentira: as funções
// servidas com REVENUECAT_BASE_URL apontando para ele, e aqui RC_MOCK_STATE
// (arquivo que ele devolve) e RC_WEBHOOK_AUTH (o mesmo valor de
// REVENUECAT_WEBHOOK_AUTH). Sem essas variáveis, esses testes são pulados.

const RC_STATE = process.env.RC_MOCK_STATE;
const RC_AUTH = process.env.RC_WEBHOOK_AUTH;

let user: TestUser;
const admin = adminClient();

const addWish = async (description: string) => {
  const { data, error } = await user.supabase.from("wishlist_items").insert({ source: "TEXT", description }).select("id").single<{ id: string }>();
  if (error) throw new Error(error.message);
  return data.id;
};
const analyze = (wishId: string) => user.call<AnalyzeWishResponse & ApiError & { plan?: string; usage?: { used: number; limit: number } }>("analyze-wish", { wishId });
const subscription = async () => (await admin.from("subscriptions").select("*").eq("user_id", user.userId).maybeSingle()).data;
const credits = async () =>
  ((await admin.from("tryon_credit_ledger").select("delta").eq("user_id", user.userId)).data ?? []).reduce((sum, row) => sum + row.delta, 0);

beforeAll(async () => {
  user = await TestUser.create();
});

describe("limites do plano Grátis", () => {
  it("permite as análises de compra do plano e recusa a seguinte", async () => {
    const limit = PLAN_LIMITS.FREE.wishAnalysesPerMonth;
    for (let n = 0; n < limit; n += 1) {
      const { status, body } = await analyze(await addWish("Camisa de linho off-white"));
      expect(status, JSON.stringify(body)).toBe(200);
    }
    const blockedId = await addWish("Camisa de linho azul");
    const { status, body } = await analyze(blockedId);
    expect(status).toBe(429);
    expect(body).toMatchObject({ error: { code: "WISH_ANALYSIS_LIMIT_REACHED" }, plan: "FREE", usage: { used: limit, limit } });
    // O desejo recusado não fica preso em "analisando".
    const { data } = await user.supabase.from("wishlist_items").select("status").eq("id", blockedId).single();
    expect(data?.status).toBe("FAILED");
  });

  it("cadastro por foto para no teto do Grátis e não tem teto no Premium", async () => {
    const other = await TestUser.create();
    const past = Array.from({ length: 60 }, () => ({ user_id: other.userId, kind: "CLASSIFICATION" }));
    expect((await admin.from("usage_events").insert(past)).error).toBeNull();
    const itemId = await other.uploadPhoto("camisa-linho.jpg");
    const blocked = await other.call<ApiError>("classify-item", { itemId });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("CLASSIFICATION_LIMIT_REACHED");

    expect((await admin.from("subscriptions").insert({ user_id: other.userId, plan: "PREMIUM" })).error).toBeNull();
    const { status, body } = await other.call<{ status: string }>("classify-item", { itemId });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.status).toBe("REVIEW_REQUIRED");
  });

  it("o usuário lê o próprio uso, mas não escreve uso, assinatura nem créditos", async () => {
    const own = await user.supabase.from("usage_events").select("kind,cost_usd").eq("kind", "WISH_ANALYSIS");
    expect(own.data).toHaveLength(PLAN_LIMITS.FREE.wishAnalysesPerMonth);

    await user.supabase.from("usage_events").delete().eq("user_id", user.userId);
    expect((await user.supabase.from("usage_events").select("id", { count: "exact", head: true })).count).toBe(PLAN_LIMITS.FREE.wishAnalysesPerMonth);
    expect((await user.supabase.from("subscriptions").insert({ user_id: user.userId, plan: "PREMIUM" })).error).not.toBeNull();
    expect((await user.supabase.from("tryon_credit_ledger").insert({ user_id: user.userId, delta: 50, reason: "COURTESY" })).error).not.toBeNull();
    expect((await user.supabase.rpc("spend_tryon_credit", { p_user: user.userId, p_ref: "x" })).error).not.toBeNull();
    expect((await user.supabase.rpc("admin_overview")).error).not.toBeNull();
    expect(await subscription()).toBeNull();
  });

  it("recusa a peça além do teto do Grátis", async () => {
    const rows = Array.from({ length: PLAN_LIMITS.FREE.items! }, () => ({ source: "MANUAL", status: "READY" }));
    expect((await user.supabase.from("wardrobe_items").insert(rows)).error).toBeNull();
    const extra = await user.supabase.from("wardrobe_items").insert({ source: "MANUAL", status: "READY" });
    expect(extra.error?.message).toContain("ITEM_LIMIT_REACHED");
  });
});

describe.skipIf(!RC_STATE || !RC_AUTH)("aviso do RevenueCat", () => {
  const setState = (state: object) => writeFileSync(RC_STATE!, JSON.stringify({ subscriber: state }));
  const webhook = async (event: object, auth = RC_AUTH!) => {
    const response = await fetch(functionsUrl("revenuecat-webhook"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: auth },
      body: JSON.stringify({ api_version: "1.0", event }),
    });
    return { status: response.status, body: (await response.json()) as { synced?: number } };
  };
  const future = new Date(Date.now() + 30 * 86400000).toISOString();
  // Cada transação da loja tem um id próprio; o servidor nunca credita o mesmo id duas vezes.
  const purchaseId = `compra-${crypto.randomUUID()}`;
  const premium = (subscriptionFields: object = {}) => ({
    entitlements: { premium: { product_identifier: "vestory_premium_mensal", expires_date: future } },
    subscriptions: { vestory_premium_mensal: { expires_date: future, store: "app_store", is_sandbox: true, period_type: "normal", ...subscriptionFields } },
    non_subscriptions: { vestory_provador_10: [{ id: purchaseId, is_sandbox: true }] },
  });

  it("recusa aviso sem a autorização combinada", async () => {
    expect((await webhook({ id: "x", type: "INITIAL_PURCHASE", app_user_id: user.userId }, "errada")).status).toBe(401);
    expect(await subscription()).toBeNull();
  });

  it("compra: grava o Premium, credita o pacote e libera o que estava bloqueado", async () => {
    setState(premium());
    const eventId = `evento-${crypto.randomUUID()}`;
    const event = { id: eventId, type: "INITIAL_PURCHASE", app_user_id: user.userId, product_id: "vestory_premium_mensal", store: "APP_STORE", environment: "SANDBOX", price_in_purchased_currency: 19.9, currency: "BRL", event_timestamp_ms: Date.now() };
    const first = await webhook(event);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.synced).toBe(1);
    expect(await subscription()).toMatchObject({ plan: "PREMIUM", status: "ACTIVE", will_renew: true, store: "app_store", sandbox: true });
    expect(await credits()).toBe(10);

    // O RevenueCat pode repetir o aviso: nada é gravado ou creditado em dobro.
    expect((await webhook(event)).status).toBe(200);
    expect(await credits()).toBe(10);
    expect((await admin.from("subscription_events").select("id,price,currency").eq("id", eventId)).data).toEqual([{ id: eventId, price: 19.9, currency: "BRL" }]);

    const { status, body } = await analyze(await addWish("Camisa de linho verde"));
    expect(status, JSON.stringify(body)).toBe(200);
    // Premium não tem teto de peças.
    expect((await user.supabase.from("wardrobe_items").insert({ source: "MANUAL", status: "READY" })).error).toBeNull();
  });

  it("o app confere a assinatura por conta própria depois da compra", async () => {
    const { status, body } = await user.call<{ plan: string; status: string }>("sync-subscription", {});
    expect(status).toBe(200);
    expect(body).toMatchObject({ plan: "PREMIUM", status: "ACTIVE" });
  });

  it("cancelamento mantém o Premium até o fim do período; vencimento volta ao Grátis", async () => {
    setState(premium({ unsubscribe_detected_at: new Date().toISOString() }));
    await webhook({ id: `evento-${crypto.randomUUID()}`, type: "CANCELLATION", app_user_id: user.userId });
    expect(await subscription()).toMatchObject({ plan: "PREMIUM", status: "CANCELLED", will_renew: false });

    const past = new Date(Date.now() - 86400000).toISOString();
    setState({ entitlements: { premium: { product_identifier: "vestory_premium_mensal", expires_date: past } }, subscriptions: { vestory_premium_mensal: { expires_date: past, store: "app_store" } }, non_subscriptions: {} });
    await webhook({ id: `evento-${crypto.randomUUID()}`, type: "EXPIRATION", app_user_id: user.userId });
    expect(await subscription()).toMatchObject({ plan: "FREE", status: "EXPIRED" });
    expect((await analyze(await addWish("Camisa de linho preta"))).status).toBe(429);
    // Os créditos comprados continuam.
    expect(await credits()).toBe(10);
  });

  it("ignora id que não é de um usuário nosso", async () => {
    const { status, body } = await webhook({ id: `evento-${crypto.randomUUID()}`, type: "RENEWAL", app_user_id: "$RCAnonymousID:abc", aliases: [crypto.randomUUID()] });
    expect(status).toBe(200);
    expect(body.synced).toBe(0);
  });
});
