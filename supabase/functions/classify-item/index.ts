import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import { z } from "zod";
import { AiError, classifyItem, createBackgroundRemover, createImageProvider, createProvider, type ImageMediaType } from "@vesto/ai";
import {
  ITEM_COLUMNS,
  WARDROBE_BUCKET,
  attributesToRow,
  cutoutPath,
  preparedPath,
  thumbnailPath,
  type ClassifyItemResponse,
  type WardrobeItemRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { imageFailure, recordItemFailure, resolveItemFailure, type ImageFailure } from "../_shared/image-failures.ts";
import { adminClient, checkQuota, recordUsage } from "../_shared/plan.ts";

// POST /functions/v1/classify-item { itemId }
// Lê a foto original do Storage, pede a ficha ao Claude e, em paralelo,
// prepara a imagem da peça (só a roupa, em fundo limpo). Leva a peça para
// REVIEW_REQUIRED (ou FAILED, com o motivo). O app acompanha por polling.

const BodySchema = z.object({ itemId: z.uuid() });

const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];
const GENERIC_FAILURE = "Não conseguimos processar a foto agora. Tente de novo.";

type PreparedFile = { path: string; bytes: Uint8Array; contentType: string };
type PreparedImage = {
  /** O gerador de imagens foi usado (entra no custo da peça). */
  generated: boolean;
  files: PreparedFile[];
  patch: { cutout_path: string; thumbnail_path: string };
};

/**
 * Prepara a imagem que o app mostra no lugar da foto original. Duas etapas,
 * cada uma opcional conforme o que está configurado:
 * 1. o gerador de imagens refaz a foto como imagem de catálogo: só a peça,
 *    centralizada, luz corrigida, fundo branco;
 * 2. o serviço de imagens (rembg) recorta o fundo e gera a miniatura.
 * Nenhuma falha aqui derruba o cadastro: sem imagem preparada, a peça fica
 * com a original, e `failure` diz o motivo para o aviso do painel.
 */
async function prepareImage(userId: string, itemId: string, bytes: ArrayBuffer, mediaType: ImageMediaType): Promise<{ image: PreparedImage | null; failure: ImageFailure | null }> {
  const env = Deno.env.toObject();
  let source: { bytes: ArrayBuffer | Uint8Array; mediaType: ImageMediaType } = { bytes, mediaType };
  let prepared: PreparedFile | null = null;
  let failure: ImageFailure | null = null;

  if (env.ITEM_IMAGE_PREP !== "off") {
    try {
      const images = createImageProvider(env);
      // O provedor fake devolve a própria foto: não há o que guardar.
      if (images.name !== "fake") {
        const output = await images.prepareGarment({ base64: encodeBase64(bytes), mediaType });
        const data = decodeBase64(output.imageBase64);
        prepared = { path: preparedPath(userId, itemId), bytes: data, contentType: output.mediaType };
        source = { bytes: data, mediaType: output.mediaType };
      }
    } catch (error) {
      failure = imageFailure(error);
      console.error(`classify-item ${itemId}: preparação da imagem indisponível: ${error instanceof Error ? error.message : error}`);
    }
  }

  try {
    const remover = createBackgroundRemover(env);
    const data = source.bytes instanceof Uint8Array ? source.bytes.slice().buffer : source.bytes;
    const cutout = remover ? await remover.remove(data, source.mediaType) : null;
    if (cutout) {
      const paths = { cutout_path: cutoutPath(userId, itemId), thumbnail_path: thumbnailPath(userId, itemId) };
      const image = {
        generated: prepared !== null,
        patch: paths,
        files: [
          { path: paths.cutout_path, bytes: decodeBase64(cutout.cutoutBase64), contentType: cutout.mediaType },
          { path: paths.thumbnail_path, bytes: decodeBase64(cutout.thumbnailBase64), contentType: cutout.mediaType },
        ],
      };
      return { image, failure };
    }
  } catch (error) {
    console.error(`classify-item ${itemId}: recorte indisponível: ${error instanceof Error ? error.message : error}`);
  }

  // Sem recorte, a imagem preparada (fundo branco) serve de detalhe e de miniatura.
  const image = prepared ? { generated: true, files: [prepared], patch: { cutout_path: prepared.path, thumbnail_path: prepared.path } } : null;
  return { image, failure };
}

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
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

  // Cada foto classificada custa uma chamada ao modelo e uma imagem tratada,
  // e tentar de novo também conta no limite mensal do Grátis. O Premium não tem
  // esse limite, mas o uso é gravado do mesmo jeito, para o custo.
  const admin = adminClient();
  const quota = await checkQuota(admin, userId, "CLASSIFICATION");
  if (quota.blocked) return quota.blocked;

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
    const bytes = await file.arrayBuffer();
    const provider = createProvider(Deno.env.toObject());

    // A preparação da imagem roda em paralelo com a classificação.
    const imageTask = prepareImage(userId, itemId, bytes, mediaType);
    const outcome = await classifyItem(provider, {
      imageBase64: encodeBase64(bytes),
      mediaType,
      filename: row.original_filename ?? undefined,
    });
    const { image: generated, failure } = await imageTask;
    const image = outcome.result.usable ? generated : null;
    let imageProblem = failure;
    let cutoutPatch: Record<string, string | null> = { cutout_path: null, thumbnail_path: null };
    if (image) {
      const storage = supabase.storage.from(WARDROBE_BUCKET);
      const uploads = await Promise.all(
        image.files.map((file) => storage.upload(file.path, file.bytes, { contentType: file.contentType, upsert: true })),
      );
      const failed = uploads.find((u) => u.error);
      if (failed) {
        console.error(`classify-item ${itemId}: upload da imagem preparada falhou: ${failed.error!.message}`);
        imageProblem = imageFailure(failed.error);
      } else cutoutPatch = image.patch;
    }

    await recordUsage(admin, userId, {
      kind: "CLASSIFICATION",
      provider: provider.name,
      model: outcome.model,
      ...outcome.usage,
      images: generated?.generated ? 1 : 0,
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
    await setStatus({ ...trace, ...cutoutPatch, ...attributesToRow(outcome.result.attributes), status: "REVIEW_REQUIRED" });
    if (cutoutPatch.cutout_path) await resolveItemFailure(admin, itemId);
    else if (imageProblem) await recordItemFailure(admin, userId, itemId, imageProblem);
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
