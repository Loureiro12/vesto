import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createBackgroundRemover, createImageProvider, type ImageMediaType } from "@vesto/ai";
import { WARDROBE_BUCKET, cutoutPath, preparedPath, thumbnailPath } from "@vesto/domain";
import { resolveItemFailure } from "./image-failures.ts";

// Preparação da imagem de peças cadastradas antes de a preparação existir.
// É o mesmo tratamento que classify-item aplica às fotos novas (imagem de
// catálogo e, com o serviço de recorte, fundo removido), sem classificar de
// novo. Usado por prepare-old-images, por retry-item-images (botão do painel) e
// pelo script de linha de comando.
//
// A foto original nunca é apagada nem alterada: só entram arquivos novos ao
// lado dela, e a peça passa a apontar para eles.

export type BackfillRow = { id: string; user_id: string; name: string | null; status: string; original_path: string };
export type BackfillFilter = { before?: string; userId?: string };

const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];

/** Peças com foto e sem imagem preparada, das mais antigas para as mais novas. */
export async function listPending(
  admin: SupabaseClient,
  filter: BackfillFilter,
  range: { from: number; to: number },
): Promise<{ rows: BackfillRow[]; total: number }> {
  let query = admin
    .from("wardrobe_items")
    .select("id,user_id,name,status,original_path", { count: "exact" })
    .in("status", ["READY", "REVIEW_REQUIRED"])
    .not("original_path", "is", null)
    .is("cutout_path", null)
    .order("created_at")
    .range(range.from, range.to);
  if (filter.userId) query = query.eq("user_id", filter.userId);
  if (filter.before) query = query.lt("created_at", new Date(filter.before).toISOString());
  const { data, error, count } = await query.returns<BackfillRow[]>();
  if (error) throw new Error(`Não foi possível listar as peças: ${error.message}`);
  return { rows: data, total: count ?? data.length };
}

/** Prepara a imagem de uma peça. Devolve o que foi feito; lança erro se não deu. */
export async function prepareOne(admin: SupabaseClient, env: Record<string, string>, row: BackfillRow): Promise<string> {
  const storage = admin.storage.from(WARDROBE_BUCKET);
  const { data: file, error: downloadError } = await storage.download(row.original_path);
  if (downloadError || !file) throw new Error(`foto original não encontrada (${downloadError?.message ?? "sem arquivo"})`);
  const mediaType = MEDIA_TYPES.find((t) => t === file.type) ?? "image/jpeg";
  const original = await file.arrayBuffer();

  const output = await createImageProvider(env).prepareGarment({ base64: encodeBase64(original), mediaType });
  const prepared = decodeBase64(output.imageBase64);

  // Com o serviço de recorte, a peça fica com recorte e miniatura; sem ele (ou se
  // ele falhar), a imagem preparada serve para os dois, como nas fotos novas.
  let files = [{ path: preparedPath(row.user_id, row.id), bytes: prepared, contentType: output.mediaType as string }];
  let patch = { cutout_path: files[0]!.path, thumbnail_path: files[0]!.path };
  let how = "imagem preparada";
  const remover = createBackgroundRemover(env);
  if (remover) {
    try {
      const cutout = await remover.remove(prepared.slice().buffer, output.mediaType);
      if (!cutout) throw new Error("o serviço não devolveu um recorte aproveitável");
      patch = { cutout_path: cutoutPath(row.user_id, row.id), thumbnail_path: thumbnailPath(row.user_id, row.id) };
      files = [
        { path: patch.cutout_path, bytes: decodeBase64(cutout.cutoutBase64), contentType: cutout.mediaType },
        { path: patch.thumbnail_path, bytes: decodeBase64(cutout.thumbnailBase64), contentType: cutout.mediaType },
      ];
      how = "imagem preparada e recortada";
    } catch (error) {
      how = `imagem preparada (recorte falhou: ${error instanceof Error ? error.message : error})`;
    }
  }

  for (const f of files) {
    const { error } = await storage.upload(f.path, f.bytes, { contentType: f.contentType, upsert: true });
    if (error) throw new Error(`upload de ${f.path} falhou: ${error.message}`);
  }
  // Só aponta a peça para os arquivos novos se ela continuar sem imagem preparada:
  // o usuário pode tê-la editado, reprocessado ou excluído nesse meio-tempo.
  const { data: updated, error } = await admin
    .from("wardrobe_items")
    .update(patch)
    .eq("id", row.id)
    .is("cutout_path", null)
    .select("id");
  if (error) throw new Error(`não foi possível atualizar a peça: ${error.message}`);
  if (!updated || updated.length === 0) {
    await storage.remove(files.map((f) => f.path));
    return "ignorada: a peça mudou durante a execução";
  }
  await resolveItemFailure(admin, row.id);
  return how;
}
