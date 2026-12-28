import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { HttpError, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/plan.ts";

// POST /functions/v1/send-push
//   { title, body, audience, platform?, userId? }  dispara uma notificação
//   { action: "receipts" }                         só confere os recibos pendentes
//
// Só administradores do painel. O envio usa o serviço de push do Expo, em
// lotes de 100 aparelhos. A resposta de cada lote (os "tickets") diz o que o
// Expo aceitou; o resultado na Apple e no Google sai depois, nos recibos, e é
// por eles que um aparelho que não recebe mais é desligado.

const EXPO = Deno.env.get("EXPO_PUSH_URL") ?? "https://exp.host/--/api/v2/push";
const BATCH = 100;
const RECEIPT_BATCH = 1000;
// O Expo pede uns 15 minutos até os recibos ficarem prontos e os guarda por um dia.
const RECEIPT_AFTER_MS = 15 * 60 * 1000;
const RECEIPT_EXPIRES_MS = 24 * 60 * 60 * 1000;

const SendSchema = z.object({
  title: z.string().trim().min(1).max(65),
  body: z.string().trim().min(1).max(240),
  audience: z.enum(["ALL", "NO_ACCOUNT", "ACCOUNT", "FREE", "PREMIUM", "USER"]),
  platform: z.enum(["IOS", "ANDROID"]).nullish(),
  userId: z.string().uuid().nullish(),
});

type Ticket = { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } };
type Receipt = { status: "ok" | "error"; message?: string; details?: { error?: string } };

async function expo<T>(path: string, body: unknown): Promise<T> {
  const token = Deno.env.get("EXPO_ACCESS_TOKEN");
  const response = await fetch(`${EXPO}/${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.data) {
    throw new Error(`Expo ${path} ${response.status}: ${JSON.stringify(data?.errors ?? data).slice(0, 300)}`);
  }
  return data.data as T;
}

async function disable(admin: SupabaseClient, tokens: string[], reason: string): Promise<void> {
  if (tokens.length === 0) return;
  const { error } = await admin.from("push_devices").update({ disabled_at: new Date().toISOString(), last_error: reason }).in("token", tokens);
  if (error) throw error;
}

/** Confere os recibos dos envios anteriores e desliga os aparelhos que saíram. */
async function checkReceipts(admin: SupabaseClient): Promise<{ checked: number; disabled: number }> {
  const now = Date.now();
  await admin.from("push_tickets").delete().lt("created_at", new Date(now - RECEIPT_EXPIRES_MS).toISOString());
  const { data: pending, error } = await admin
    .from("push_tickets")
    .select("receipt_id,token")
    .lt("created_at", new Date(now - RECEIPT_AFTER_MS).toISOString())
    .limit(RECEIPT_BATCH * 5);
  if (error) throw error;
  let checked = 0;
  let disabled = 0;
  for (let i = 0; i < pending.length; i += RECEIPT_BATCH) {
    const slice = pending.slice(i, i + RECEIPT_BATCH);
    const receipts = await expo<Record<string, Receipt>>("getReceipts", { ids: slice.map((row) => row.receipt_id) });
    const done = slice.filter((row) => receipts[row.receipt_id]);
    const gone = done.filter((row) => receipts[row.receipt_id].details?.error === "DeviceNotRegistered").map((row) => row.token);
    await disable(admin, gone, "DeviceNotRegistered");
    if (done.length > 0) {
      const { error: removeError } = await admin.from("push_tickets").delete().in("receipt_id", done.map((row) => row.receipt_id));
      if (removeError) throw removeError;
    }
    checked += done.length;
    disabled += gone.length;
  }
  return { checked, disabled };
}

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
  if (adminError) throw adminError;
  if (isAdmin !== true) throw new HttpError(403, "NOT_ADMIN", "Esta conta não é de administrador.");

  const admin = adminClient();
  const raw = await readJson(req);
  if ((raw as { action?: unknown })?.action === "receipts") return json(await checkReceipts(admin));

  const parsed = SendSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, "INVALID_BODY", "Informe título (até 65 caracteres), mensagem (até 240) e público.");
  const { title, body, audience } = parsed.data;
  const platform = parsed.data.platform ?? null;
  const target = audience === "USER" ? (parsed.data.userId ?? null) : null;
  if (audience === "USER" && !target) throw new HttpError(400, "INVALID_BODY", "Informe o cliente que vai receber.");

  // Antes de enviar, para não repetir o envio a quem já saiu.
  try {
    await checkReceipts(admin);
  } catch (e) {
    console.error(`send-push: conferência de recibos falhou: ${e instanceof Error ? e.message : e}`);
  }

  const { data: targets, error: targetsError } = await admin.rpc("push_targets", { p_audience: audience, p_platform: platform, p_user: target });
  if (targetsError) throw targetsError;
  const tokens = (targets as { token: string }[]).map((row) => row.token);

  const { data: campaign, error: campaignError } = await admin
    .from("push_campaigns")
    .insert({ created_by: userId, title, body, audience, platform, target_user: target, devices: tokens.length })
    .select("id")
    .single();
  if (campaignError) throw campaignError;

  let sent = 0;
  let failed = 0;
  let stopped: string | null = null;
  for (let i = 0; i < tokens.length; i += BATCH) {
    const slice = tokens.slice(i, i + BATCH);
    let tickets: Ticket[];
    try {
      tickets = await expo<Ticket[]>("send", slice.map((to) => ({ to, title, body, sound: "default", channelId: "default", data: { campaign: campaign.id } })));
    } catch (e) {
      // Um lote recusado inteiro: para aqui e conta o resto como falha.
      stopped = e instanceof Error ? e.message : String(e);
      console.error(`send-push ${campaign.id}: ${stopped}`);
      failed += tokens.length - i;
      break;
    }
    const accepted = tickets.flatMap((ticket, index) => (ticket.status === "ok" && ticket.id ? [{ receipt_id: ticket.id, campaign_id: campaign.id, token: slice[index] }] : []));
    const gone = slice.filter((_, index) => tickets[index]?.details?.error === "DeviceNotRegistered");
    sent += accepted.length;
    failed += slice.length - accepted.length;
    await disable(admin, gone, "DeviceNotRegistered");
    if (accepted.length > 0) {
      const { error: ticketsError } = await admin.from("push_tickets").insert(accepted);
      if (ticketsError) console.error(`send-push ${campaign.id}: recibos não gravados: ${ticketsError.message}`);
    }
  }

  const { error: updateError } = await admin.from("push_campaigns").update({ sent, failed }).eq("id", campaign.id);
  if (updateError) throw updateError;
  return json({ id: campaign.id, devices: tokens.length, sent, failed, error: stopped });
});
