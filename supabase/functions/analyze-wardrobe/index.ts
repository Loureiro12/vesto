import { AiError, createProvider, reviewWardrobe } from "@vesto/ai";
import {
  ANALYSIS_LIMITS,
  AVOID_COLORS,
  AffinitiesSchema,
  DEFAULT_STYLE_PROFILE,
  ITEM_COLUMNS,
  RESTRICTION_LABELS,
  parseWish,
  rowToWardrobeItem,
  styleProfileFromDna,
  type AnalyzeWardrobeResponse,
  type Restriction,
  type WardrobeItem,
  type WardrobeItemRow,
  type WishRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, serve } from "../_shared/http.ts";
import { adminClient, checkQuota, recordUsage } from "../_shared/plan.ts";

// POST /functions/v1/analyze-wardrobe
// Diagnóstico do guarda-roupa e próximas compras sugeridas. A IA propõe; o
// código mede cada sugestão antes de gravar. Uma análise por usuário: a nova
// substitui a anterior.

const GENERIC_FAILURE = "Não conseguimos analisar o seu guarda-roupa agora. Tente de novo.";

type ProfileRow = { avoided_colors: string[]; restrictions: string[]; style_current: unknown; style_desired: unknown };
type WishSummary = Pick<WishRow, "description" | "page" | "purchased_at" | "attributes" | "fit" | "analysis" | "stores">;

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);

  const admin = adminClient();
  const [items, profile, wishes, quota] = await Promise.all([
    supabase.from("wardrobe_items").select(ITEM_COLUMNS).eq("status", "READY").order("created_at").returns<WardrobeItemRow[]>(),
    supabase.from("profiles").select("avoided_colors,restrictions,style_current,style_desired").maybeSingle<ProfileRow>(),
    supabase.from("wishlist_items").select("description,page,purchased_at,attributes,fit,analysis,stores").returns<WishSummary[]>(),
    checkQuota(admin, userId, "WARDROBE_ANALYSIS"),
  ]);
  if (items.error) throw items.error;
  if (profile.error) throw profile.error;
  if (wishes.error) throw wishes.error;

  const wardrobe = (items.data ?? []).map(rowToWardrobeItem).filter((i): i is WardrobeItem => i !== null);
  const active = wardrobe.filter((i) => i.availability !== "ARCHIVED");
  if (active.length < ANALYSIS_LIMITS.minItems) {
    throw new HttpError(409, "NOT_ENOUGH_ITEMS", `Cadastre pelo menos ${ANALYSIS_LIMITS.minItems} peças para liberar a análise.`);
  }
  if (quota.blocked) return quota.blocked;

  const save = async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("wardrobe_analyses").upsert({ user_id: userId, ...patch }, { onConflict: "user_id" });
    if (error) throw error;
  };
  const respond = (status: "READY" | "FAILED", provider: string, failureReason: string | null) =>
    json({ status, provider, failureReason } satisfies AnalyzeWardrobeResponse);

  await save({ status: "PROCESSING", failure_reason: null });

  try {
    const current = AffinitiesSchema.safeParse(profile.data?.style_current);
    const desired = AffinitiesSchema.safeParse(profile.data?.style_desired);
    const hasDna = current.success && desired.success && Object.keys(desired.data).length > 0;
    const avoided = profile.data?.avoided_colors ?? [];
    const wishNames = (wishes.data ?? [])
      .filter((wish) => !wish.purchased_at)
      .flatMap((wish) => parseWish(wish).attributes?.name ?? wish.page?.title ?? wish.description ?? [])
      .slice(0, 30);

    const provider = createProvider(Deno.env.toObject());
    const review = await reviewWardrobe(provider, {
      items: wardrobe,
      context: { current: hasDna ? current.data : null, desired: hasDna ? desired.data : null, avoidedColors: avoided },
      profile: hasDna ? styleProfileFromDna({ current: current.data, desired: desired.data }, DEFAULT_STYLE_PROFILE) : null,
      preferences: {
        avoidedColors: avoided.flatMap((code) => AVOID_COLORS.find((c) => c.code === code)?.label ?? []),
        restrictions: (profile.data?.restrictions ?? []).flatMap((code) => RESTRICTION_LABELS[code as Restriction] ?? []),
      },
      wishNames,
    });

    await save({
      status: "READY",
      failure_reason: null,
      analysis: review.analysis,
      item_count: review.itemCount,
      ai_provider: provider.name,
      ai_model: review.model,
      ai_usage: review.usage,
      analyzed_at: new Date().toISOString(),
    });
    // Só a análise que deu certo conta no limite do mês.
    await recordUsage(admin, userId, { kind: "WARDROBE_ANALYSIS", provider: provider.name, model: review.model, ...review.usage });
    return respond("READY", provider.name, null);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // A análise nunca fica presa em PROCESSING. A anterior, se havia, continua gravada.
    await save({ status: "FAILED", failure_reason: GENERIC_FAILURE });
    if (error instanceof AiError) {
      console.error(`analyze-wardrobe ${userId}: ${error.code} ${error.message}`);
      return aiErrorResponse(error);
    }
    throw error;
  }
});
