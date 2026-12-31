import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { WARDROBE_BUCKET, originalPath } from "@vesto/domain";
import { ApiError, classify, itemLimitMessage, keys } from "./api";
import { queryClient } from "./query";
import { ensureSession, supabase } from "./supabase";

export type PickedPhoto = { uri: string; width: number; height: number; filename?: string | null };

const MAX_SIDE = 1600;

/** JPEG de até 1600 px. Reencodar também descarta o EXIF (localização etc.). */
export async function normalize(photo: PickedPhoto): Promise<string> {
  const context = ImageManipulator.manipulate(photo.uri);
  if (Math.max(photo.width, photo.height) > MAX_SIDE) {
    context.resize(photo.width >= photo.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
  return saved.uri;
}

async function markFailed(itemId: string, reason: string): Promise<void> {
  await supabase.from("wardrobe_items").update({ status: "FAILED", failure_reason: reason }).eq("id", itemId);
}

/** Recusas com motivo próprio (limite do mês) aparecem como são, e não como falha genérica. */
function failureMessage(error: unknown): string {
  if (error instanceof ApiError && (error.code === "CLASSIFICATION_LIMIT_REACHED" || error.code === "AI_CONSENT_REQUIRED")) return error.message;
  return "Não conseguimos processar a foto agora. Tente de novo.";
}

async function process(itemId: string, userId: string, photo: PickedPhoto): Promise<void> {
  try {
    const path = originalPath(userId, itemId);
    const bytes = await new File(await normalize(photo)).arrayBuffer();
    const { error: uploadError } = await supabase.storage
      .from(WARDROBE_BUCKET)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
    if (uploadError) throw new Error(uploadError.message);
    const { error } = await supabase
      .from("wardrobe_items")
      .update({ original_path: path, status: "QUEUED" })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
  } catch {
    await markFailed(itemId, "Não conseguimos enviar a foto. Verifique a conexão e tente de novo.");
    return;
  }
  try {
    await classify(itemId);
  } catch (error) {
    // A função grava FAILED quando a falha acontece nela. Se a chamada nem
    // chegou lá, ou foi recusada antes de começar, a peça ficaria presa em QUEUED.
    const { data } = await supabase.from("wardrobe_items").select("status").eq("id", itemId).maybeSingle();
    if (data?.status === "QUEUED" || data?.status === "PROCESSING") {
      await markFailed(itemId, failureMessage(error));
    }
  }
}

let queue: Promise<void> = Promise.resolve();

/**
 * Troca a foto de exemplo de uma peça pela foto da pessoa. A peça continua a
 * mesma, então os looks em que ela aparece passam a mostrar a foto nova.
 */
export async function replacePhoto(itemId: string, photo: PickedPhoto): Promise<void> {
  const userId = await ensureSession();
  const { error } = await supabase
    .from("wardrobe_items")
    .update({ status: "UPLOADING", failure_reason: null, cutout_path: null, thumbnail_path: null })
    .eq("id", itemId);
  if (error) throw new Error(error.message);
  await queryClient.invalidateQueries({ queryKey: keys.items });
  queue = queue
    .then(() => process(itemId, userId, photo))
    .finally(() => queryClient.invalidateQueries({ queryKey: keys.items }));
}

/**
 * Cria uma peça por foto (UPLOADING) e processa em fila, uma de cada vez, em
 * segundo plano. A tela de pendências acompanha os estados por polling.
 */
export async function addPhotos(photos: PickedPhoto[]): Promise<void> {
  const userId = await ensureSession();
  const { data, error } = await supabase
    .from("wardrobe_items")
    .insert(photos.map((p) => ({ original_filename: p.filename ?? null })))
    .select("id")
    .returns<{ id: string }[]>();
  if (error) throw new Error(itemLimitMessage(error.message));
  await queryClient.invalidateQueries({ queryKey: keys.items });

  data.forEach((row, index) => {
    queue = queue
      .then(() => process(row.id, userId, photos[index]!))
      .finally(() => queryClient.invalidateQueries({ queryKey: keys.items }));
  });
}
