import { AiError, buildLooks, createProvider } from "@vesto/ai";
import {
  GenerateLooksRequestSchema,
  ITEM_COLUMNS,
  RequiredItemError,
  rowToWardrobeItem,
  selectCandidates,
  styleProfileFromDna,
  type GenerateLooksResponse,
  type WardrobeItem,
  type WardrobeItemRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { loadLookContext } from "../_shared/look-context.ts";
import { adminClient, checkQuota, isFirstUse, recordUsage } from "../_shared/plan.ts";

// POST /functions/v1/generate-looks
// O backend filtra as peças candidatas, o Claude escolhe e explica as
// combinações, e o backend valida IDs e composição antes de gravar.
// Só geração bem-sucedida conta no limite mensal, e a primeira da conta não conta.

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = await readJson(req);
  const parsed = GenerateLooksRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, "INVALID_BODY", `${issue?.path.join(".") || "corpo"}: ${issue?.message ?? "inválido"}`);
  }
  const request = parsed.data;
  const context = await loadLookContext(supabase, request.occasion);
  // O perfil de estilo vem do DNA gravado no onboarding; o corpo da requisição
  // só vale quando o chamador manda um perfil explícito.
  if (!(body as { profile?: unknown } | null)?.profile) {
    request.profile = styleProfileFromDna(context.dna, request.profile);
  }

  // Só geração bem-sucedida conta no limite mensal do plano.
  const admin = adminClient();
  const { used, limit, blocked } = await checkQuota(admin, userId, "GENERATION");
  if (blocked) return blocked;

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
  const counted = !(await isFirstUse(admin, userId, "GENERATION"));
  await recordUsage(admin, userId, { kind: "GENERATION", counted, provider: provider.name, model: result.model, ...result.usage });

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
    usage: { used: counted ? used + 1 : used, limit },
  } satisfies GenerateLooksResponse);
});
