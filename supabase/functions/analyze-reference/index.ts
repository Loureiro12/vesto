import { encodeBase64 } from "@std/encoding/base64";
import { z } from "zod";
import { AiError, createProvider, type ImageMediaType } from "@vesto/ai";
import { STYLES, WARDROBE_BUCKET, type AnalyzeReferenceResponse } from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, readJson, serve } from "../_shared/http.ts";

// POST /functions/v1/analyze-reference { referenceId, filename? }
// Lê as roupas de uma imagem de referência (tela 34) e grava as
// características e as afinidades de estilo. A pessoa na imagem não é analisada.

const BodySchema = z.object({ referenceId: z.uuid(), filename: z.string().max(200).optional() });
const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];
const GENERIC_FAILURE = "Não conseguimos analisar esta imagem agora. Tente de novo.";

serve(async (req) => {
  const { supabase } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe referenceId (uuid).");
  const { referenceId, filename } = body.data;

  const { data: row, error } = await supabase
    .from("style_references")
    .select("id,image_path,status")
    .eq("id", referenceId)
    .maybeSingle<{ id: string; image_path: string | null; status: string }>();
  if (error) throw error;
  if (!row) throw new HttpError(404, "REFERENCE_NOT_FOUND", "Referência não encontrada.");
  if (!row.image_path) throw new HttpError(422, "REFERENCE_WITHOUT_IMAGE", "A referência não tem imagem enviada.");

  const update = async (patch: Record<string, unknown>) => {
    const { error: updateError } = await supabase.from("style_references").update(patch).eq("id", referenceId);
    if (updateError) throw updateError;
  };
  const respond = (status: "READY" | "FAILED", provider: string, traits: string[], failureReason: string | null) =>
    json({ referenceId, status, provider, traits, failureReason } satisfies AnalyzeReferenceResponse);

  try {
    const { data: file, error: downloadError } = await supabase.storage.from(WARDROBE_BUCKET).download(row.image_path);
    if (downloadError || !file) {
      await update({ status: "FAILED", failure_reason: "Não encontramos a imagem enviada." });
      throw new HttpError(422, "IMAGE_NOT_FOUND", "A imagem da referência não está no Storage.");
    }
    const provider = createProvider(Deno.env.toObject());
    const { output, model } = await provider.analyzeReference({
      imageBase64: encodeBase64(await file.arrayBuffer()),
      mediaType: MEDIA_TYPES.find((t) => t === file.type) ?? "image/jpeg",
      filename,
    });
    if (!output.usable) {
      const reason = "Não encontramos roupas nesta imagem.";
      await update({ status: "FAILED", failure_reason: reason, ai_provider: provider.name, ai_model: model });
      return respond("FAILED", provider.name, [], reason);
    }
    const traits = [...new Set(output.traits.map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 4);
    const affinities = Object.fromEntries(
      STYLES.map((s) => [s, Math.round(Math.min(1, Math.max(0, output.styleAffinities[s])) * 100) / 100]),
    );
    await update({ status: "READY", traits, style_affinities: affinities, ai_provider: provider.name, ai_model: model });
    return respond("READY", provider.name, traits, null);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    await update({ status: "FAILED", failure_reason: GENERIC_FAILURE });
    if (e instanceof AiError) {
      console.error(`analyze-reference ${referenceId}: ${e.code} ${e.message}`);
      return aiErrorResponse(e);
    }
    throw e;
  }
});
