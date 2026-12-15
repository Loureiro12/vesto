import { encodeBase64 } from "@std/encoding/base64";
import { z } from "zod";
import { AiError, createProvider, toPhotoCheck, type ImageMediaType } from "@vesto/ai";
import {
  PhotoCheckSchema,
  TRYON_CONSENT_ACCEPTED,
  WARDROBE_BUCKET,
  tryonCandidatePath,
  tryonPhotoPath,
  type TryonPhotoResponse,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, readJson, serve } from "../_shared/http.ts";

// POST /functions/v1/tryon-photo
//   { action: "check", filename? }             confere a foto candidata (tela 29)
//   { action: "confirm", consentVersion }      passa a usar a foto aprovada
// O app envia a foto para users/{id}/tryon/candidate.jpg antes de chamar.

const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check"), filename: z.string().max(200).optional() }),
  z.object({ action: z.literal("confirm"), consentVersion: z.string() }),
]);

const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe action: check ou confirm.");
  const candidate = tryonCandidatePath(userId);
  const storage = supabase.storage.from(WARDROBE_BUCKET);

  if (body.data.action === "check") {
    const { data: file, error } = await storage.download(candidate);
    if (error || !file) throw new HttpError(422, "PHOTO_NOT_FOUND", "Envie a foto antes de conferir.");
    let provider;
    let result;
    try {
      provider = createProvider(Deno.env.toObject());
      result = await provider.checkPersonPhoto({
        imageBase64: encodeBase64(await file.arrayBuffer()),
        mediaType: MEDIA_TYPES.find((t) => t === file.type) ?? "image/jpeg",
        filename: body.data.filename,
      });
    } catch (e) {
      if (e instanceof AiError) {
        console.error(`tryon-photo ${userId}: ${e.code} ${e.message}`);
        return aiErrorResponse(e);
      }
      throw e;
    }
    const check = toPhotoCheck(result.output);
    const { error: saveError } = await supabase
      .from("tryon_profiles")
      .upsert({ user_id: userId, candidate_check: check, candidate_checked_at: new Date().toISOString() });
    if (saveError) throw saveError;
    return json({ action: "check", provider: provider.name, check, confirmed: false } satisfies TryonPhotoResponse);
  }

  // confirm: só vale para uma candidata que passou na verificação, e com o
  // consentimento em uma versão aceita do texto.
  if (!TRYON_CONSENT_ACCEPTED.includes(body.data.consentVersion)) {
    throw new HttpError(422, "CONSENT_REQUIRED", "Autorize o uso da foto para gerar prévias.");
  }
  const { data: profile, error: loadError } = await supabase
    .from("tryon_profiles")
    .select("candidate_check")
    .eq("user_id", userId)
    .maybeSingle<{ candidate_check: unknown }>();
  if (loadError) throw loadError;
  const check = PhotoCheckSchema.safeParse(profile?.candidate_check);
  if (!check.success) throw new HttpError(422, "PHOTO_NOT_CHECKED", "Confira a foto antes de usar.");
  if (!check.data.approved) throw new HttpError(422, "PHOTO_REJECTED", check.data.reason ?? "A foto não serve para o provador.");

  const { data: file, error: downloadError } = await storage.download(candidate);
  if (downloadError || !file) throw new HttpError(422, "PHOTO_NOT_FOUND", "Envie a foto de novo.");
  const photoPath = tryonPhotoPath(userId);
  const { error: uploadError } = await storage.upload(photoPath, file, { contentType: file.type || "image/jpeg", upsert: true });
  if (uploadError) throw uploadError;
  await storage.remove([candidate]);

  const { error: saveError } = await supabase.from("tryon_profiles").upsert({
    user_id: userId,
    photo_path: photoPath,
    consent_at: new Date().toISOString(),
    consent_version: body.data.consentVersion,
    candidate_check: null,
    candidate_checked_at: null,
  });
  if (saveError) throw saveError;
  return json({ action: "confirm", provider: "none", check: check.data, confirmed: true } satisfies TryonPhotoResponse);
});
