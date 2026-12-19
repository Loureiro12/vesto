import { z } from "zod";
import { AiError, createProvider } from "@vesto/ai";
import {
  MATERIAL_LABELS,
  WISH_COLUMNS,
  parseWish,
  subcategoryLabel,
  type FindWishStoresResponse,
  type WishRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { adminClient, checkQuota, recordUsage } from "../_shared/plan.ts";

// POST /functions/v1/find-wish-stores { wishId }
// Procura a peça desejada em lojas com a busca na web da IA. Roda só a pedido
// do usuário e tem limite mensal, porque cada busca é cobrada à parte.
// Só busca bem-sucedida conta no limite.

const BodySchema = z.object({ wishId: z.uuid() });
const FAILURE = "Não conseguimos buscar em lojas agora. Tente de novo.";

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe wishId (uuid).");
  const { wishId } = body.data;

  const { data: row, error: loadError } = await supabase.from("wishlist_items").select(WISH_COLUMNS).eq("id", wishId).maybeSingle<WishRow>();
  if (loadError) throw loadError;
  if (!row) throw new HttpError(404, "WISH_NOT_FOUND", "Desejo não encontrado.");
  const { attributes, analysis } = parseWish(row);
  if (row.status !== "READY" || !attributes) throw new HttpError(409, "WISH_NOT_READY", "A peça ainda não foi analisada.");

  const admin = adminClient();
  const { used, limit, blocked } = await checkQuota(admin, userId, "STORE_SEARCH");
  if (blocked) return blocked;

  const update = async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("wishlist_items").update(patch).eq("id", wishId);
    if (error) throw error;
  };
  await update({ stores_status: "SEARCHING", stores_note: null });

  try {
    const provider = createProvider(Deno.env.toObject());
    const summary = [
      attributes.name,
      subcategoryLabel(attributes.subcategory),
      `cor ${attributes.colorPrimary.name.toLowerCase()}`,
      attributes.material === "UNKNOWN" ? null : MATERIAL_LABELS[attributes.material].toLowerCase(),
      "masculino",
    ]
      .filter(Boolean)
      .join(", ");
    const { output, model, usage } = await provider.findStores({
      query: analysis?.searchQuery || attributes.name,
      summary,
      productUrl: row.product_url ?? undefined,
    });
    const note = output.offers.length === 0 ? (output.note ?? "Não achamos esta peça à venda agora.") : output.note;
    await update({ stores: output.offers, stores_status: "READY", stores_note: note, stores_searched_at: new Date().toISOString() });
    await recordUsage(admin, userId, { kind: "STORE_SEARCH", provider: provider.name, model, ...usage });
    return json({
      wishId,
      status: "READY",
      provider: provider.name,
      offers: output.offers,
      note,
      usage: { used: used + 1, limit },
    } satisfies FindWishStoresResponse);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    await update({ stores_status: "FAILED", stores_note: FAILURE });
    if (error instanceof AiError) {
      console.error(`find-wish-stores ${wishId}: ${error.code} ${error.message}`);
      return aiErrorResponse(error);
    }
    throw error;
  }
});
