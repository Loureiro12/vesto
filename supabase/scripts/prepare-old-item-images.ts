// Versão de linha de comando da função prepare-old-images, para quem prefere
// rodar da própria máquina (precisa das chaves no ambiente; a função usa as que
// já estão nos secrets do projeto).
//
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

import { createClient } from "@supabase/supabase-js";
import { createImageProvider } from "@vesto/ai";
import { listPending, prepareOne, type BackfillRow } from "../functions/_shared/backfill-images.ts";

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

async function loadPending(): Promise<BackfillRow[]> {
  const rows: BackfillRow[] = [];
  for (let from = 0; rows.length < limit; from += PAGE) {
    const page = await listPending(supabase, { before, userId: onlyUser }, { from, to: from + PAGE - 1 });
    rows.push(...page.rows);
    if (page.rows.length < PAGE) break;
  }
  return rows.slice(0, limit);
}

const prepare = (row: BackfillRow) => prepareOne(supabase, Deno.env.toObject(), row);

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
