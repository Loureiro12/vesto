import { HttpError, json, readJson, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/plan.ts";
import { isUserId, syncSubscriber } from "../_shared/revenuecat.ts";

// POST /functions/v1/revenuecat-webhook
// Aviso do RevenueCat a cada compra, renovação, cancelamento, vencimento...
// Não usa o JWT do Supabase (verify_jwt = false em config.toml): quem chama é
// o RevenueCat, que manda no cabeçalho Authorization o valor combinado em
// REVENUECAT_WEBHOOK_AUTH. O aviso é guardado para o painel e, em seguida, o
// estado de cada usuário citado é relido no RevenueCat.
//
// Qualquer resposta diferente de 200 faz o RevenueCat tentar de novo (até 5
// vezes), então falha ao reler devolve 500 de propósito.

type RevenueCatEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
  product_id?: string;
  store?: string;
  environment?: string;
  price_in_purchased_currency?: number;
  currency?: string;
  event_timestamp_ms?: number;
};

function sameSecret(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = new TextEncoder().encode(received);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ (b[i % b.length] ?? 0);
  return diff === 0;
}

serve(async (req) => {
  const expected = Deno.env.get("REVENUECAT_WEBHOOK_AUTH");
  if (!expected) throw new HttpError(500, "NOT_CONFIGURED", "REVENUECAT_WEBHOOK_AUTH não está definida.");
  if (!sameSecret(req.headers.get("Authorization"), expected)) throw new HttpError(401, "UNAUTHENTICATED", "Autorização inválida.");

  const event = ((await readJson(req)) as { event?: RevenueCatEvent } | null)?.event;
  if (!event?.id || !event.type) throw new HttpError(400, "INVALID_BODY", "Aviso sem event.id ou event.type.");
  if (event.type === "TEST") return json({ received: true });

  const admin = adminClient();
  // Só ids com cara de usuário nosso, e que existem: a consulta ao RevenueCat
  // criaria um cliente novo para um id desconhecido.
  const candidates = [
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
    ...(event.transferred_from ?? []),
    ...(event.transferred_to ?? []),
  ].filter(isUserId);
  const userIds: string[] = [];
  for (const id of new Set(candidates)) {
    const { data } = await admin.auth.admin.getUserById(id);
    if (data?.user) userIds.push(id);
  }

  const { error: logError } = await admin.from("subscription_events").upsert(
    {
      id: event.id,
      user_id: userIds[0] ?? null,
      type: event.type,
      product_id: event.product_id ?? null,
      store: event.store ?? null,
      environment: event.environment ?? null,
      price: event.price_in_purchased_currency ?? null,
      currency: event.currency ?? null,
      event_at: event.event_timestamp_ms ? new Date(event.event_timestamp_ms).toISOString() : null,
      raw: event,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (logError) console.error(`revenuecat-webhook ${event.id}: aviso não gravado: ${logError.message}`);

  for (const userId of userIds) await syncSubscriber(admin, userId);
  return json({ received: true, synced: userIds.length });
});
