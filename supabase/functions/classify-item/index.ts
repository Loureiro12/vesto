import { encodeBase64 } from "@std/encoding/base64";
import { z } from "zod";
import { AiError, classifyItem, createProvider, type ImageMediaType } from "@vesto/ai";
import {
  ITEM_COLUMNS,
  LIMITS,
  WARDROBE_BUCKET,
  attributesToRow,
  type ClassifyItemResponse,
  type WardrobeItemRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, errorResponse, json, monthStart, readJson, serve } from "../_shared/http.ts";

// POST /functions/v1/classify-item { itemId }
// Lê a foto original do Storage, pede a ficha ao Claude e leva a peça para
// REVIEW_REQUIRED (ou FAILED, com o motivo). O app acompanha por polling.

const BodySchema = z.object({ itemId: z.uuid() });

const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];
const GENERIC_FAILURE = "Não conseguimos processar a foto agora. Tente de novo.";

serve(async (req) => {
  const { supabase } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe itemId (uuid).");
  const { itemId } = body.data;

  const { data: row, error: loadError } = await supabase
    .from("wardrobe_items")
    .select(ITEM_COLUMNS)
    .eq("id", itemId)
    .maybeSingle<WardrobeItemRow>();
  if (loadError) throw loadError;
  if (!row) throw new HttpError(404, "ITEM_NOT_FOUND", "Peça não encontrada.");
  if (row.status === "READY" || row.status === "PROCESSING") {
    throw new HttpError(409, "ITEM_NOT_CLASSIFIABLE", `A peça está em ${row.status} e não pode ser classificada.`);
  }
  if (!row.original_path) throw new HttpError(422, "ITEM_WITHOUT_PHOTO", "A peça não tem foto enviada.");

  const { count, error: countError } = await supabase
    .from("wardrobe_items")
    .select("id", { count: "exact", head: true })
    .gte("classified_at", monthStart());
  if (countError) throw countError;
  if ((count ?? 0) >= LIMITS.classificationsPerMonth) {
    return errorResponse(429, "CLASSIFICATION_LIMIT_REACHED", "Você atingiu o limite de classificações deste mês.");
  }

  const setStatus = async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("wardrobe_items").update(patch).eq("id", itemId);
    if (error) throw error;
  };
  await setStatus({ status: "PROCESSING", failure_reason: null });

  const respond = (status: ClassifyItemResponse["status"], provider: string, model: string | null, failureReason: string | null) =>
    json({ itemId, status, provider, model, failureReason } satisfies ClassifyItemResponse);

  try {
    const { data: file, error: downloadError } = await supabase.storage.from(WARDROBE_BUCKET).download(row.original_path);
    if (downloadError || !file) {
      await setStatus({ status: "FAILED", failure_reason: "Não encontramos a foto enviada. Envie de novo." });
      throw new HttpError(422, "PHOTO_NOT_FOUND", "A foto da peça não está no Storage.");
    }
    const mediaType = MEDIA_TYPES.find((t) => t === file.type) ?? "image/jpeg";
    const provider = createProvider(Deno.env.toObject());
    const outcome = await classifyItem(provider, {
      imageBase64: encodeBase64(await file.arrayBuffer()),
      mediaType,
      filename: row.original_filename ?? undefined,
    });

    const trace = {
      ai_provider: provider.name,
      ai_model: outcome.model,
      ai_raw: outcome.raw,
      ai_usage: outcome.usage,
      classified_at: new Date().toISOString(),
    };
    if (!outcome.result.usable) {
      await setStatus({ ...trace, status: "FAILED", failure_reason: outcome.result.message });
      return respond("FAILED", provider.name, outcome.model, outcome.result.message);
    }
    await setStatus({ ...trace, ...attributesToRow(outcome.result.attributes), status: "REVIEW_REQUIRED" });
    return respond("REVIEW_REQUIRED", provider.name, outcome.model, null);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // A peça nunca fica presa em PROCESSING: qualquer falha vira FAILED, e a
    // tela de pendências oferece "Tentar de novo" ou "Preencher à mão".
    await setStatus({ status: "FAILED", failure_reason: GENERIC_FAILURE });
    if (error instanceof AiError) {
      console.error(`classify-item ${itemId}: ${error.code} ${error.message}`);
      return aiErrorResponse(error);
    }
    throw error;
  }
});
