import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import { z } from "zod";
import { AiError, createImageProvider, type ImageMediaType, type TryOnInput } from "@vesto/ai";
import {
  WARDROBE_BUCKET,
  tryonPreviewPath,
  type GenerateTryonResponse,
  type Slot,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, errorResponse, json, readJson, serve } from "../_shared/http.ts";
import { imageFailure, recordTryonFailure } from "../_shared/image-failures.ts";
import { adminClient, checkTryon, recordUsage } from "../_shared/plan.ts";

// POST /functions/v1/generate-tryon { lookId }
// Gera a prévia "look em você": foto do usuário + fotos das peças do look.
// A prévia nasce PROCESSING e termina READY ou FAILED; o app acompanha por
// polling e pode sair da tela. Só prévia READY conta no limite mensal.

const BodySchema = z.object({ lookId: z.uuid() });

const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];
const mediaTypeOf = (type: string): ImageMediaType => MEDIA_TYPES.find((t) => t === type) ?? "image/jpeg";

// Ordem em que as peças entram na imagem. Acessórios ficam de fora: são
// pequenos demais para o gerador reproduzir com fidelidade.
const SLOT_ORDER: Slot[] = ["TOP", "BOTTOM", "FOOTWEAR", "OUTERWEAR"];
const GENERIC_FAILURE = "Não conseguimos gerar a prévia agora. Tente de novo.";

type LookRow = {
  id: string;
  look_items: { slot: Slot; wardrobe_items: { name: string | null; original_path: string | null } | null }[];
};

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe lookId (uuid).");
  const { lookId } = body.data;
  const storage = supabase.storage.from(WARDROBE_BUCKET);

  const { data: look, error: lookError } = await supabase
    .from("looks")
    .select("id,look_items(slot,wardrobe_items(name,original_path))")
    .eq("id", lookId)
    .maybeSingle<LookRow>();
  if (lookError) throw lookError;
  if (!look) throw new HttpError(404, "LOOK_NOT_FOUND", "Look não encontrado.");

  const { data: profile, error: profileError } = await supabase
    .from("tryon_profiles")
    .select("photo_path,consent_at")
    .eq("user_id", userId)
    .maybeSingle<{ photo_path: string | null; consent_at: string | null }>();
  if (profileError) throw profileError;
  if (!profile?.photo_path || !profile.consent_at) {
    throw new HttpError(409, "TRYON_PHOTO_REQUIRED", "Envie uma foto de corpo inteiro para ver o look em você.");
  }

  const pieces = SLOT_ORDER.flatMap((slot) => look.look_items.filter((li) => li.slot === slot)).filter(
    (li) => li.wardrobe_items?.original_path,
  );
  if (pieces.length === 0) {
    throw new HttpError(422, "LOOK_WITHOUT_PHOTOS", "As peças deste look ainda não têm foto sua. Fotografe pelo menos uma para ver o look em você.");
  }

  // A prévia sai do que o plano inclui (cota do mês no Premium, degustação no
  // Grátis) e, quando isso acaba, de um crédito comprado.
  const admin = adminClient();
  const { plan, allowance } = await checkTryon(admin, userId);
  const { used, limit } = allowance.included;
  if (!allowance.allowed) {
    return errorResponse(
      429,
      "PREVIEW_LIMIT_REACHED",
      plan === "FREE"
        ? "Você já usou as prévias de degustação. Assine o Premium ou compre créditos para continuar."
        : "Você usou as prévias deste mês. Compre créditos para continuar.",
      { usage: { used, limit }, plan, credits: allowance.credits },
    );
  }

  const { data: preview, error: insertError } = await supabase
    .from("tryon_previews")
    .insert({ look_id: lookId })
    .select("id")
    .single<{ id: string }>();
  if (insertError) throw insertError;
  const startedAt = Date.now();
  const finish = async (patch: Record<string, unknown>) => {
    const { error } = await supabase
      .from("tryon_previews")
      .update({ ...patch, duration_ms: Date.now() - startedAt })
      .eq("id", preview.id);
    if (error) throw error;
  };
  const respond = (status: "READY" | "FAILED", provider: string, model: string | null, failureReason: string | null, usedNow: number) =>
    json({ previewId: preview.id, lookId, status, provider, model, failureReason, usage: { used: usedNow, limit } } satisfies GenerateTryonResponse);

  let providerName = "none";
  try {
    const download = async (path: string) => {
      const { data, error } = await storage.download(path);
      if (error || !data) throw new HttpError(422, "PHOTO_NOT_FOUND", `Foto não encontrada no Storage: ${path}`);
      return { base64: encodeBase64(await data.arrayBuffer()), mediaType: mediaTypeOf(data.type) };
    };
    const person = await download(profile.photo_path);
    const garments: TryOnInput["garments"] = [];
    for (const piece of pieces) {
      garments.push({
        ...(await download(piece.wardrobe_items!.original_path!)),
        slot: piece.slot,
        name: piece.wardrobe_items!.name ?? "peça",
      });
    }

    const provider = createImageProvider(Deno.env.toObject());
    providerName = provider.name;
    const output = await provider.generateTryOn({ person, garments });

    const imagePath = tryonPreviewPath(userId, preview.id);
    const { error: uploadError } = await storage.upload(imagePath, decodeBase64(output.imageBase64), {
      contentType: output.mediaType,
      upsert: true,
    });
    if (uploadError) throw uploadError;
    // O crédito só sai quando a prévia ficou pronta. Se o saldo acabou nesse
    // meio-tempo (dois pedidos juntos), a prévia é entregue assim mesmo.
    let paid = false;
    if (allowance.source === "CREDIT") {
      const { data: spent, error: spendError } = await admin.rpc("spend_tryon_credit", { p_user: userId, p_ref: `preview:${preview.id}` });
      paid = spent === true;
      if (!paid) console.error(`generate-tryon ${preview.id}: crédito não debitado: ${spendError?.message ?? "sem saldo"}`);
    }
    await finish({ status: "READY", image_path: imagePath, ai_provider: provider.name, ai_model: output.model });
    // Paga com crédito, a prévia fica fora da cota do plano; a de degustação não
    // desconta da cota do Premium de quem assinar depois. O custo é registrado igual.
    await recordUsage(admin, userId, { kind: "TRYON", provider: provider.name, images: 1, counted: !paid, trial: allowance.source === "TRIAL" });
    return respond("READY", provider.name, output.model, null, allowance.source === "CREDIT" ? used : used + 1);
  } catch (error) {
    // A prévia nunca fica presa em PROCESSING.
    const refused = error instanceof AiError && error.code === "IMAGE_REFUSED";
    const reason = refused ? "O gerador de imagens não conseguiu montar esta prévia. Tente outra foto ou outro look." : GENERIC_FAILURE;
    await finish({ status: "FAILED", failure_reason: reason, ai_provider: providerName });
    if (error instanceof AiError) {
      console.error(`generate-tryon ${preview.id}: ${error.code} ${error.message}`);
      // Recusa depende da foto; o resto é problema do serviço e vai para o aviso do painel.
      if (!refused) await recordTryonFailure(admin, userId, imageFailure(error));
      // Recusa do gerador é um resultado do pedido, não um erro do servidor.
      return refused ? respond("FAILED", providerName, null, reason, used) : aiErrorResponse(error);
    }
    throw error;
  }
});
