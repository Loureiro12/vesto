import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { estimateCostUsd, type CostInput } from "@vesto/ai";
import {
  effectivePlan,
  monthlyLimit,
  tryonAllowance,
  type PlanId,
  type SubscriptionRow,
  type TryonAllowance,
  type UsageKind,
} from "@vesto/domain";
import { errorResponse, monthStart } from "./http.ts";
import { secretKey } from "./keys.ts";

// Plano do usuário e registro de uso. Tudo aqui usa a chave secreta, porque o
// usuário não pode escrever nestas tabelas; por isso toda consulta filtra por
// user_id explicitamente (a RLS não vale para esta chave).

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function loadPlan(admin: SupabaseClient, userId: string): Promise<PlanId> {
  const { data, error } = await admin
    .from("subscriptions")
    .select("plan,period_ends_at,courtesy_until")
    .eq("user_id", userId)
    .maybeSingle<Pick<SubscriptionRow, "plan" | "period_ends_at" | "courtesy_until">>();
  if (error) throw error;
  return effectivePlan(data);
}

async function countUsage(admin: SupabaseClient, userId: string, kind: UsageKind, since?: string): Promise<number> {
  let query = admin
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("counted", true);
  // Na cota do mês a degustação fica de fora: ela só vale para o total da conta.
  if (since) query = query.eq("trial", false).gte("created_at", since);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

/** Primeiro uso da conta. O primeiro look é por conta da casa: não gasta a cota do mês. */
export async function isFirstUse(admin: SupabaseClient, userId: string, kind: UsageKind): Promise<boolean> {
  const { count, error } = await admin.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", kind);
  if (error) throw error;
  return count === 0;
}

export type Quota = { plan: PlanId; used: number; limit: number };

const LIMIT_MESSAGES: Record<Exclude<UsageKind, "TRYON">, [code: string, what: string]> = {
  CLASSIFICATION: ["CLASSIFICATION_LIMIT_REACHED", "os cadastros de peças por foto"],
  GENERATION: ["GENERATION_LIMIT_REACHED", "as gerações de looks"],
  WISH_ANALYSIS: ["WISH_ANALYSIS_LIMIT_REACHED", "as análises de compra"],
  STORE_SEARCH: ["STORE_SEARCH_LIMIT_REACHED", "as buscas em lojas"],
  WARDROBE_ANALYSIS: ["ANALYSIS_LIMIT_REACHED", "as análises do guarda-roupa"],
  // Nunca chega ao usuário: suggest-looks monta por regra quando o limite acaba.
  SUGGESTION: ["SUGGESTION_LIMIT_REACHED", "as sugestões de look"],
};

/**
 * Uso do mês contra o limite do plano. `blocked` vem preenchido com a resposta
 * 429 quando o limite acabou; ela leva o plano, para o app oferecer o Premium.
 */
export async function checkQuota(
  admin: SupabaseClient,
  userId: string,
  kind: Exclude<UsageKind, "TRYON">,
): Promise<Quota & { blocked: Response | null }> {
  const plan = await loadPlan(admin, userId);
  const used = await countUsage(admin, userId, kind, monthStart());
  const limit = monthlyLimit(plan, kind);
  const [code, what] = LIMIT_MESSAGES[kind];
  const blocked =
    used >= limit
      ? errorResponse(
          429,
          code,
          plan === "FREE"
            ? `Você usou ${what} do plano Grátis neste mês. O Premium libera mais.`
            : `Você usou todas ${what} deste mês.`,
          { usage: { used, limit }, plan },
        )
      : null;
  return { plan, used, limit, blocked };
}

/** De onde sai a próxima prévia do provador: cota do plano, degustação ou crédito. */
export async function checkTryon(admin: SupabaseClient, userId: string): Promise<{ plan: PlanId; allowance: TryonAllowance }> {
  const [plan, usedThisMonth, usedEver, ledger] = await Promise.all([
    loadPlan(admin, userId),
    countUsage(admin, userId, "TRYON", monthStart()),
    countUsage(admin, userId, "TRYON"),
    admin.from("tryon_credit_ledger").select("delta").eq("user_id", userId).returns<{ delta: number }[]>(),
  ]);
  if (ledger.error) throw ledger.error;
  const credits = ledger.data.reduce((sum, row) => sum + row.delta, 0);
  return { plan, allowance: tryonAllowance(plan, { usedThisMonth, usedEver, credits }) };
}

/**
 * `counted: false` registra o custo sem gastar a cota do plano (prévia paga com
 * crédito, primeiro look da conta). `trial: true` marca a degustação do Grátis, que não gasta a cota do mês.
 */
export type UsageRecord = CostInput & { kind: UsageKind; provider: string; counted?: boolean; trial?: boolean };

/**
 * Grava uma chamada de IA. Falha aqui não derruba a resposta ao usuário, que
 * já recebeu o resultado: fica no log.
 */
export async function recordUsage(admin: SupabaseClient, userId: string, record: UsageRecord): Promise<void> {
  const { kind, provider, counted = true, trial = false, ...cost } = record;
  const { error } = await admin.from("usage_events").insert({
    user_id: userId,
    kind,
    counted,
    trial,
    provider,
    model: cost.model ?? null,
    input_tokens: cost.inputTokens ?? 0,
    output_tokens: cost.outputTokens ?? 0,
    images: cost.images ?? 0,
    web_searches: cost.webSearches ?? 0,
    cost_usd: provider === "fake" ? 0 : estimateCostUsd(cost, Deno.env.toObject()),
  });
  if (error) console.error(`usage_events ${kind} de ${userId} não gravado: ${error.message}`);
}
