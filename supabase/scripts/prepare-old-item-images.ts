// Prepara a imagem das peças cadastradas antes de a preparação existir: refaz
// a foto como imagem de catálogo (só a peça, fundo limpo) e, se o serviço de
// recorte estiver configurado, remove o fundo e gera a miniatura. É o mesmo
// tratamento que a função classify-item aplica às fotos novas, sem classificar
// de novo: nome, categoria e demais atributos da peça não mudam.
//
// A foto original nunca é apagada nem alterada; o script só grava arquivos
// novos ao lado dela e aponta a peça para eles. Para desfazer numa peça, o app
// tem "Usar a foto original" na tela da peça.
//
// Uso (a partir da raiz do repositório):
//   deno run --allow-net --allow-env --config supabase/scripts/deno.json \
//     supabase/scripts/prepare-old-item-images.ts [--apply] [--before DATA] [--limit N] [--user UUID]
//
// Sem --apply só lista o que seria feito.
// --before limita às peças criadas antes de uma data (ISO, por exemplo
// 2026-12-15T00:00:00Z). Use a data em que a preparação entrou no ar: sem ela,
// o script também refaz peças novas em que o usuário escolheu "Usar a foto
// original", porque elas ficam iguais às antigas no banco.
// Variáveis de ambiente:
//   SUPABASE_URL                URL do projeto
//   SUPABASE_SERVICE_ROLE_KEY   chave service_role (o script lê peças de todos os usuários)
//   GEMINI_API_KEY              a mesma chave usada pelas funções
//   CUTOUT_SERVICE_URL          opcional: serviço de recorte de fundo (apps/image-processing)
//   CUTOUT_SERVICE_TOKEN        opcional
// Cada peça preparada custa uma chamada ao gerador de imagens.

import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import { createClient } from "@supabase/supabase-js";
import { createBackgroundRemover, createImageProvider, type ImageMediaType } from "@vesto/ai";
import { WARDROBE_BUCKET, cutoutPath, preparedPath, thumbnailPath } from "@vesto/domain";

type Row = { id: string; user_id: string; name: string | null; status: string; original_path: string };

const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];
const PAGE = 200;

function option(name: string): string | undefined {
  const index = Deno.args.indexOf(name);
  return index >= 0 ? Deno.args[index + 1] : undefined;
}

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    console.error(`Defina ${name} antes de rodar.`);
    Deno.exit(2);
  }
  return value;
}

const apply = Deno.args.includes("--apply");
const limit = option("--limit") ? Number(option("--limit")) : Infinity;
const onlyUser = option("--user");
const before = option("--before");
if (before && Number.isNaN(Date.parse(before))) {
  console.error("--before precisa ser uma data ISO, por exemplo 2026-12-15T00:00:00Z.");
  Deno.exit(2);
}
if (Number.isNaN(limit) || limit <= 0) {
  console.error("--limit precisa ser um número maior que zero.");
  Deno.exit(2);
}

const supabase = createClient(required("SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const storage = supabase.storage.from(WARDROBE_BUCKET);

/** Peças com foto e sem imagem preparada, das mais antigas para as mais novas. */
async function loadPending(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; rows.length < limit; from += PAGE) {
    let query = supabase
      .from("wardrobe_items")
      .select("id,user_id,name,status,original_path")
      .in("status", ["READY", "REVIEW_REQUIRED"])
      .not("original_path", "is", null)
      .is("cutout_path", null)
      .order("created_at")
      .range(from, from + PAGE - 1);
    if (onlyUser) query = query.eq("user_id", onlyUser);
    if (before) query = query.lt("created_at", new Date(before).toISOString());
    const { data, error } = await query.returns<Row[]>();
    if (error) throw new Error(`Não foi possível listar as peças: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows.slice(0, limit);
}

async function prepare(row: Row): Promise<string> {
  const { data: file, error: downloadError } = await storage.download(row.original_path);
  if (downloadError || !file) throw new Error(`foto original não encontrada (${downloadError?.message ?? "sem arquivo"})`);
  const mediaType = MEDIA_TYPES.find((t) => t === file.type) ?? "image/jpeg";
  const original = await file.arrayBuffer();

  const env = Deno.env.toObject();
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
  // o usuário pode tê-la editado, reprocessado ou excluído enquanto o script rodava.
  const { data: updated, error } = await supabase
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
  return how;
}

const pending = await loadPending();
console.log(
  `${pending.length} ${pending.length === 1 ? "peça" : "peças"} com foto e sem imagem preparada` +
    `${before ? ` criadas antes de ${new Date(before).toISOString()}` : ""}${onlyUser ? ` do usuário ${onlyUser}` : ""}${Number.isFinite(limit) ? ` (limite ${limit})` : ""}.`,
);
if (!apply) {
  for (const row of pending) console.log(`  ${row.id}  ${row.status}  ${row.name ?? "(sem nome)"}`);
  console.log("\nNada foi alterado. Rode de novo com --apply para preparar as imagens.");
  Deno.exit(0);
}
// Falha cedo, antes da primeira peça, se a chave do gerador de imagens estiver faltando.
if (createImageProvider(Deno.env.toObject()).name === "fake") {
  console.error("IMAGE_PROVIDER=fake não prepara imagem nenhuma. Remova a variável para rodar de verdade.");
  Deno.exit(2);
}

let done = 0;
let failed = 0;
for (const [index, row] of pending.entries()) {
  const label = `[${index + 1}/${pending.length}] ${row.id} ${row.name ?? "(sem nome)"}`;
  try {
    const result = await prepare(row);
    if (result.startsWith("ignorada")) console.log(`${label}: ${result}`);
    else {
      done += 1;
      console.log(`${label}: ${result}`);
    }
  } catch (error) {
    failed += 1;
    console.error(`${label}: FALHOU, peça mantida com a foto original. ${error instanceof Error ? error.message : error}`);
  }
}
console.log(`\nConcluído: ${done} preparadas, ${failed} com falha, ${pending.length - done - failed} ignoradas.`);
if (failed > 0) Deno.exit(1);
