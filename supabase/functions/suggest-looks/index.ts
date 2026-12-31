import { buildLooks, createProvider } from "@vesto/ai";
import {
  ITEM_COLUMNS,
  basicSuggestion,
  catalogFor,
  outfitToSuggestion,
  parseSuggestions,
  refreshSuggestions,
  rowToWardrobeItem,
  selectCandidates,
  toCatalogItem,
  type GenerateLooksRequest,
  type SuggestLooksResponse,
  type SuggestedLook,
  type WardrobeItem,
  type WardrobeItemRow,
} from "@vesto/domain";
import { z } from "zod";
import { HttpError, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { loadLookContext } from "../_shared/look-context.ts";
import { adminClient, checkQuota, recordUsage } from "../_shared/plan.ts";

// POST /functions/v1/suggest-looks { generationId }
// Uma tentativa parou por falta de peça (status MISSING_ITEMS). Completa a
// combinação com peças do catálogo e grava em look_generations.suggestions.
// Não gasta geração. Tem limite próprio; quando ele acaba, ou quando a IA
// falha, a combinação sai por regra: a pessoa nunca fica sem sugestão.

const BodySchema = z.object({ generationId: z.uuid() });

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe generationId (uuid).");
  const { generationId } = body.data;

  const [generation, itemRows] = await Promise.all([
    supabase
      .from("look_generations")
      .select("request,status,suggestions")
      .eq("id", generationId)
      .maybeSingle<{ request: GenerateLooksRequest; status: string; suggestions: unknown }>(),
    supabase.from("wardrobe_items").select(ITEM_COLUMNS).eq("status", "READY").order("created_at").returns<WardrobeItemRow[]>(),
  ]);
  if (generation.error) throw generation.error;
  if (itemRows.error) throw itemRows.error;
  if (!generation.data) throw new HttpError(404, "GENERATION_NOT_FOUND", "Pedido de look não encontrado.");
  if (generation.data.status !== "MISSING_ITEMS") throw new HttpError(409, "NOTHING_MISSING", "Este pedido não tem peça faltando.");

  const items = (itemRows.data ?? []).map(rowToWardrobeItem).filter((i): i is WardrobeItem => i !== null);
  // A peça obrigatória pode ter saído do guarda-roupa ou ido para a lavanderia desde o pedido.
  const { requiredItemId, ...rest } = generation.data.request;
  const required = items.find((i) => i.id === requiredItemId && i.availability === "AVAILABLE" && i.category !== "FULL_BODY");
  const request: GenerateLooksRequest = required ? { ...rest, requiredItemId } : rest;
  const { candidates, missingCategories } = selectCandidates(items, request);
  const respond = (looks: SuggestedLook[], provider: string) => json({ generationId, provider, looks } satisfies SuggestLooksResponse);
  if (missingCategories.length === 0) return respond([], "none");

  // Já sugerido e ainda válido: abrir a tela de novo não gasta outra chamada.
  const saved = parseSuggestions(generation.data.suggestions);
  if (refreshSuggestions(saved, candidates).length > 0) return respond(saved, "none");

  const context = await loadLookContext(supabase, request.occasion);
  const catalog = catalogFor(request, missingCategories.map((m) => m.category), context.preferences);
  // Acessório não muda a decisão de cadastrar ou comprar o que falta.
  const owned = candidates.filter((c) => c.category !== "ACCESSORY");

  let looks: SuggestedLook[] = [];
  let provider = "none";
  const admin = adminClient();
  const { blocked } = await checkQuota(admin, userId, "SUGGESTION");
  if (!blocked) {
    try {
      const ai = createProvider(Deno.env.toObject());
      const suggested = catalog.map(toCatalogItem);
      const result = await buildLooks(ai, request, [...owned, ...suggested], context.look, new Set(suggested.map((s) => s.id)));
      looks = result.outfits.map(outfitToSuggestion);
      provider = ai.name;
      await recordUsage(admin, userId, { kind: "SUGGESTION", provider, model: result.model, ...result.usage });
    } catch (error) {
      console.error(`suggest-looks ${userId}: ${error instanceof Error ? error.message : error}`);
    }
  }
  if (looks.length === 0) {
    const basic = basicSuggestion(owned, catalog, request);
    if (!basic) throw new HttpError(500, "NO_SUGGESTION", "Não foi possível montar uma sugestão.");
    looks = [basic];
  }

  const { error } = await supabase.from("look_generations").update({ suggestions: looks }).eq("id", generationId);
  if (error) throw error;
  return respond(looks, provider);
});
