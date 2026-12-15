import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createImageProvider } from "@vesto/ai";
import { listPending, prepareOne } from "../_shared/backfill-images.ts";
import { HttpError, json, serve } from "../_shared/http.ts";

// POST /functions/v1/prepare-old-images { apply?, limit?, before?, userId?, skip? }
// Tarefa de manutenção: prepara a imagem das peças cadastradas antes de a
// preparação existir, usando as chaves que já estão nos secrets do projeto.
//
// Não é chamada pelo app. Só aceita a chave service_role do próprio projeto,
// porque mexe em peças de todos os usuários.
//
// Cada chamada trata poucas peças (o tempo de uma função é limitado) e diz
// quantas ainda faltam: repita até "remaining" chegar a zero. Sem "apply": true
// a função só conta e lista, sem alterar nada.

const BodySchema = z.object({
  apply: z.boolean().default(false),
  limit: z.number().int().min(1).max(5).default(3),
  /** Só peças criadas antes desta data (ISO). */
  before: z.iso.datetime({ offset: true }).optional(),
  userId: z.uuid().optional(),
  /** Pula as N pendentes mais antigas: serve para passar por peças que falham sempre. */
  skip: z.number().int().min(0).default(0),
});

/** Para de pegar peça nova perto do limite de tempo da função. */
const TIME_BUDGET_MS = 100_000;

function sameKey(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/** Só quem apresenta a chave service_role do projeto passa. */
function requireServiceRole(req: Request): void {
  const expected = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const presented = [req.headers.get("Authorization")?.replace(/^Bearer\s+/i, ""), req.headers.get("apikey")].filter(
    (key): key is string => Boolean(key),
  );
  if (!expected || !presented.some((key) => sameKey(key, expected))) {
    throw new HttpError(403, "FORBIDDEN", "Esta função só aceita a chave service_role do projeto.");
  }
}

serve(async (req) => {
  requireServiceRole(req);
  // Corpo vazio vale como {}: a chamada mais simples só consulta.
  const raw = (await req.text()).trim();
  let parsed: unknown = {};
  if (raw !== "") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new HttpError(400, "INVALID_BODY", "O corpo da requisição precisa ser JSON.");
    }
  }
  const body = BodySchema.safeParse(parsed);
  if (!body.success) {
    const issue = body.error.issues[0];
    throw new HttpError(400, "INVALID_BODY", `${issue?.path.join(".") || "corpo"}: ${issue?.message ?? "inválido"}`);
  }
  const { apply, limit, before, userId, skip } = body.data;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const filter = { before, userId };
  const pending = await listPending(admin, filter, { from: skip, to: skip + limit - 1 });

  if (!apply) {
    return json({
      applied: false,
      remaining: pending.total,
      next: pending.rows.map((row) => ({ id: row.id, name: row.name, status: row.status })),
      message: 'Nada foi alterado. Envie { "apply": true } para preparar as imagens.',
    });
  }

  const env = Deno.env.toObject();
  // Falha antes da primeira peça se a chave do gerador de imagens estiver faltando.
  if (createImageProvider(env).name === "fake") {
    throw new HttpError(409, "IMAGE_PROVIDER_FAKE", "IMAGE_PROVIDER=fake não prepara imagem nenhuma.");
  }

  const started = Date.now();
  const results: { id: string; name: string | null; result: string; ok: boolean }[] = [];
  for (const row of pending.rows) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    try {
      results.push({ id: row.id, name: row.name, result: await prepareOne(admin, env, row), ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`prepare-old-images ${row.id}: ${message}`);
      results.push({ id: row.id, name: row.name, result: `falhou, peça mantida com a foto original: ${message}`, ok: false });
    }
  }
  const prepared = results.filter((r) => r.ok && !r.result.startsWith("ignorada")).length;
  const failed = results.filter((r) => !r.ok).length;
  // As que falharam continuam na lista e voltariam para sempre; quem chama vê em "failed".
  const after = await listPending(admin, filter, { from: 0, to: 0 });
  return json({ applied: true, prepared, failed, remaining: after.total, results });
});
