import { z } from "zod";
import { createImageProvider } from "@vesto/ai";
import { prepareOne, type BackfillRow } from "../_shared/backfill-images.ts";
import { HttpError, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { imageFailure } from "../_shared/image-failures.ts";
import { adminClient } from "../_shared/plan.ts";

// POST /functions/v1/retry-item-images { run? }
// Botão "Refazer imagens" do painel: refaz a imagem das peças em que o gerador
// falhou no cadastro (image_failures). Só administradores do painel.
//
// Cada chamada trata um lote pequeno, porque o tempo de uma função é limitado, e
// devolve `run`: o painel repete a chamada com ele até `done`. Cada peça entra
// uma vez só por rodada, então as que falham de novo não prendem o painel.

const BodySchema = z.object({ run: z.iso.datetime({ offset: true }).optional() });

const BATCH = 3;
/** Falhas que não dependem da foto: insistir nas outras peças daria no mesmo. */
const BLOCKING = ["IMAGE_RATE_LIMITED", "IMAGE_AUTH", "IMAGE_NOT_CONFIGURED"];

serve(async (req) => {
  const { supabase } = await authenticate(req);
  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
  if (adminError) throw adminError;
  if (isAdmin !== true) throw new HttpError(403, "NOT_ADMIN", "Esta conta não é de administrador.");

  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "run precisa ser uma data ISO.");
  const run = body.data.run ?? new Date().toISOString();

  // Antes de reservar peças: sem gerador de verdade não há o que refazer.
  const env = Deno.env.toObject();
  if (createImageProvider(env).name === "fake") {
    throw new HttpError(409, "IMAGE_PROVIDER_FAKE", "O servidor está com o gerador de imagens de teste, que não refaz imagens.");
  }

  const admin = adminClient();
  const { data: rows, error: claimError } = await admin.rpc("claim_item_images", { p_run: run, p_limit: BATCH });
  if (claimError) throw claimError;

  const results = await Promise.all(
    (rows as BackfillRow[]).map(async (row) => {
      try {
        // "ignorada": a pessoa mexeu na peça nesse meio-tempo; não conta como feita.
        const how = await prepareOne(admin, env, row);
        const prepared = !how.startsWith("ignorada");
        if (!prepared) await release(row.id, {});
        return { prepared, failure: null };
      } catch (error) {
        const failure = imageFailure(error);
        console.error(`retry-item-images ${row.id}: ${failure.code} ${failure.message}`);
        await release(row.id, failure);
        return { prepared: false, failure };
      }
    }),
  );

  async function release(itemId: string, patch: { code?: string; message?: string }) {
    const { error } = await admin
      .from("image_failures")
      .update({ ...patch, claimed_until: null, last_attempt_at: new Date().toISOString() })
      .eq("item_id", itemId);
    if (error) console.error(`retry-item-images ${itemId}: falha não gravada: ${error.message}`);
  }

  const failures = results.flatMap((r) => (r.failure ? [r.failure] : []));
  // Para quando o motivo vale para todas, ou quando o lote inteiro caiu no fornecedor.
  const stopped =
    failures.find((f) => BLOCKING.includes(f.code)) ??
    (failures.length === BATCH && failures.every((f) => f.code === "IMAGE_UPSTREAM") ? failures[0] : null);

  return json({
    run,
    prepared: results.filter((r) => r.prepared).length,
    failed: failures.length,
    stopped: stopped ?? null,
    done: stopped !== null || results.length < BATCH,
  });
});
