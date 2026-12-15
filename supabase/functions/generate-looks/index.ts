import { AiError, buildLooks, createProvider } from "@vesto/ai";
import {
  AVOID_COLORS,
  AffinitiesSchema,
  DRESS_CODE_LABELS,
  EMPTY_LOOK_CONTEXT,
  GenerateLooksRequestSchema,
  OCCASION_LABELS,
  RESTRICTION_LABELS,
  blendWithReferences,
  styleProfileFromDna,
  summarizeDismissals,
  summarizeReferences,
  type Affinities,
  type ReferenceIntent,
  type DressCode,
  type LookContext,
  type Occasion,
  type Restriction,
  ITEM_COLUMNS,
  LIMITS,
  RequiredItemError,
  rowToWardrobeItem,
  selectCandidates,
  type GenerateLooksResponse,
  type WardrobeItem,
  type WardrobeItemRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, errorResponse, json, monthStart, readJson, serve, type Session } from "../_shared/http.ts";

// POST /functions/v1/generate-looks
// O backend filtra as peças candidatas, o Claude escolhe e explica as
// combinações, e o backend valida IDs e composição antes de gravar.
// Só geração bem-sucedida conta no limite mensal.

type ProfileRow = {
  dress_code: string | null;
  avoided_colors: string[];
  restrictions: string[];
  style_current: unknown;
  style_desired: unknown;
};

type ReferenceRow = { traits: string[]; style_affinities: unknown; intent: ReferenceIntent; liked: string[] };

/** Preferências do perfil, referências de estilo e descartes dos últimos 60 dias. */
async function loadContext(supabase: Session["supabase"], occasion: Occasion) {
  const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const [profile, references, dismissed] = await Promise.all([
    supabase.from("profiles").select("dress_code,avoided_colors,restrictions,style_current,style_desired").maybeSingle<ProfileRow>(),
    supabase.from("style_references").select("traits,style_affinities,intent,liked").eq("status", "READY").returns<ReferenceRow[]>(),
    supabase
      .from("looks")
      .select("dismiss_reasons,look_generations(request)")
      .gte("dismissed_at", since)
      .returns<{ dismiss_reasons: string[]; look_generations: { request: { occasion?: Occasion } } | null }[]>(),
  ]);
  if (profile.error) throw profile.error;
  if (references.error) throw references.error;
  if (dismissed.error) throw dismissed.error;

  const row = profile.data;
  // Afinidades fora do formato viram vazio: a referência ainda conta pelas características.
  const refs = (references.data ?? []).map((r) => {
    const affinities = AffinitiesSchema.safeParse(r.style_affinities);
    return { ...r, style_affinities: (affinities.success ? affinities.data : {}) as Affinities };
  });
  const current = AffinitiesSchema.safeParse(row?.style_current);
  const desired = AffinitiesSchema.safeParse(row?.style_desired);
  const hasDna = current.success && desired.success && Object.keys(desired.data).length > 0;
  const workOccasion = occasion === "WORK" || occasion === "MEETING";

  const look: LookContext = row
    ? {
        avoidedColors: row.avoided_colors.flatMap((code) => AVOID_COLORS.find((c) => c.code === code)?.label ?? []),
        restrictions: row.restrictions.flatMap((code) => RESTRICTION_LABELS[code as Restriction] ?? []),
        dressCode: workOccasion && row.dress_code ? (DRESS_CODE_LABELS[row.dress_code as DressCode] ?? null) : null,
        references: summarizeReferences(refs),
        dismissalFeedback: summarizeDismissals(
          (dismissed.data ?? []).map((d) => ({
            occasion: OCCASION_LABELS[d.look_generations?.request.occasion ?? "OTHER"] ?? "outra ocasião",
            reasons: d.dismiss_reasons,
          })),
        ),
      }
    : EMPTY_LOOK_CONTEXT;
  // As referências puxam a direção de estilo do pedido: as do estilo desejado
  // ajustam o DNA desejado, e as do atual, o atual. O DNA gravado não muda.
  const dna = hasDna
    ? {
        current: blendWithReferences(current.data, refs.filter((r) => r.intent === "CURRENT")),
        desired: blendWithReferences(desired.data, refs.filter((r) => r.intent === "DESIRED")),
      }
    : null;
  return { look, dna };
}

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = await readJson(req);
  const parsed = GenerateLooksRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, "INVALID_BODY", `${issue?.path.join(".") || "corpo"}: ${issue?.message ?? "inválido"}`);
  }
  const request = parsed.data;
  const context = await loadContext(supabase, request.occasion);
  // O perfil de estilo vem do DNA gravado no onboarding; o corpo da requisição
  // só vale quando o chamador manda um perfil explícito.
  if (!(body as { profile?: unknown } | null)?.profile) {
    request.profile = styleProfileFromDna(context.dna, request.profile);
  }

  const { count, error: countError } = await supabase
    .from("look_generations")
    .select("id", { count: "exact", head: true })
    .eq("status", "SUCCEEDED")
    .gte("created_at", monthStart());
  if (countError) throw countError;
  const used = count ?? 0;
  const limit = LIMITS.generationsPerMonth;
  if (used >= limit) {
    return errorResponse(429, "GENERATION_LIMIT_REACHED", "Você usou todas as gerações deste mês.", {
      usage: { used, limit },
    });
  }

  const { data: rows, error: itemsError } = await supabase
    .from("wardrobe_items")
    .select(ITEM_COLUMNS)
    .eq("status", "READY")
    .order("created_at")
    .returns<WardrobeItemRow[]>();
  if (itemsError) throw itemsError;
  const items = (rows ?? []).map(rowToWardrobeItem).filter((i): i is WardrobeItem => i !== null);

  let selection;
  try {
    selection = selectCandidates(items, request);
  } catch (error) {
    if (error instanceof RequiredItemError) throw new HttpError(422, error.code, error.message);
    throw error;
  }

  const startedAt = Date.now();
  const saveGeneration = async (fields: Record<string, unknown>): Promise<string> => {
    const { data, error } = await supabase
      .from("look_generations")
      .insert({ request, slot_options: selection.slotOptions, ...fields, duration_ms: Date.now() - startedAt })
      .select("id")
      .single<{ id: string }>();
    if (error) throw error;
    return data.id;
  };

  if (selection.missingCategories.length > 0) {
    const generationId = await saveGeneration({
      status: "MISSING_ITEMS",
      missing_categories: selection.missingCategories,
    });
    return json({
      generationId,
      provider: "none",
      model: null,
      outfits: [],
      limitations: [],
      missingCategories: selection.missingCategories,
      slotOptions: selection.slotOptions,
      usage: { used, limit },
    } satisfies GenerateLooksResponse);
  }

  let provider;
  let result;
  try {
    provider = createProvider(Deno.env.toObject());
    result = await buildLooks(provider, request, selection.candidates, context.look);
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    console.error(`generate-looks ${userId}: ${error.code} ${error.message}`);
    await saveGeneration({ status: "FAILED", error: `${error.code}: ${error.message}`, ai_provider: provider?.name ?? null });
    return aiErrorResponse(error);
  }

  const generationId = await saveGeneration({
    status: "SUCCEEDED",
    limitations: result.limitations,
    ai_provider: provider.name,
    ai_model: result.model,
    ai_usage: { ...result.usage, attempts: result.attempts },
  });

  const { data: lookRows, error: looksError } = await supabase
    .from("looks")
    .insert(
      result.outfits.map((o) => ({
        generation_id: generationId,
        type: o.type,
        name: o.name,
        explanation: o.explanation,
        styling_tips: o.stylingTips,
      })),
    )
    .select("id,type")
    .returns<{ id: string; type: string }[]>();
  if (looksError) throw looksError;

  const outfits = result.outfits.map((o) => ({ ...o, id: lookRows!.find((l) => l.type === o.type)!.id }));
  const { error: linkError } = await supabase.from("look_items").insert(
    outfits.flatMap((o) =>
      o.items.map((item, position) => ({ look_id: o.id, item_id: item.itemId, slot: item.slot, position })),
    ),
  );
  if (linkError) throw linkError;

  return json({
    generationId,
    provider: provider.name,
    model: result.model,
    outfits,
    limitations: result.limitations,
    missingCategories: [],
    slotOptions: selection.slotOptions,
    usage: { used: used + 1, limit },
  } satisfies GenerateLooksResponse);
});
