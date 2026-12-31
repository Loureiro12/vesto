import type { SupabaseClient } from "@supabase/supabase-js";
import { AiError } from "@vesto/ai";
import { alertInBackground } from "./image-alert.ts";

// Registro das falhas do gerador de imagens (tabela image_failures), que
// alimenta o aviso do painel, o alerta por e-mail e a fila de retry-item-images. Nada aqui lança
// erro: um registro que falha não pode derrubar o pedido da pessoa.

export type ImageFailure = { code: string; message: string };

export function imageFailure(error: unknown): ImageFailure {
  return {
    code: error instanceof AiError ? error.code : "UNKNOWN",
    message: (error instanceof Error ? error.message : String(error)).slice(0, 500),
  };
}

/** A peça ficou com a foto original porque a imagem falhou. */
export async function recordItemFailure(admin: SupabaseClient, userId: string, itemId: string, failure: ImageFailure): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await admin.from("image_failures").upsert(
    { user_id: userId, kind: "ITEM", item_id: itemId, ...failure, created_at: now, last_attempt_at: now, claimed_until: null, resolved_at: null },
    { onConflict: "item_id" },
  );
  if (error) console.error(`image_failures da peça ${itemId} não gravado: ${error.message}`);
  else alertInBackground(admin);
}

/** A imagem da peça saiu: tira da fila, se estava nela. */
export async function resolveItemFailure(admin: SupabaseClient, itemId: string): Promise<void> {
  const { error } = await admin
    .from("image_failures")
    .update({ resolved_at: new Date().toISOString(), claimed_until: null })
    .eq("item_id", itemId)
    .is("resolved_at", null);
  if (error) console.error(`image_failures da peça ${itemId} não resolvido: ${error.message}`);
}

export async function recordTryonFailure(admin: SupabaseClient, userId: string, failure: ImageFailure): Promise<void> {
  const { error } = await admin.from("image_failures").insert({ user_id: userId, kind: "TRYON", ...failure });
  if (error) console.error(`image_failures do provador não gravado: ${error.message}`);
  else alertInBackground(admin);
}
