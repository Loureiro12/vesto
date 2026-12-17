// Copia uma conta para outra, sem mudar nada na origem. Feito para preencher a
// conta de demonstração das lojas com um guarda-roupa de verdade.
// (Para passar os dados de vez para outra conta, use migrate-account.ts.)
//
// Uso (a partir da raiz do repositório):
//   deno run --allow-net --allow-env --config supabase/scripts/deno.json \
//     supabase/scripts/copy-account.ts --from CONTA --to CONTA [--with-body-photo] [--apply]
//
// CONTA é o e-mail ou o id do usuário. Sem --apply só mostra o que seria feito.
//
// Vão: peças prontas, looks, categorias, lista de desejos e o DNA de estilo.
// Não vão: nome, autorização de IA, referências de estilo, nome dos arquivos e
// buscas em lojas. Foto de corpo inteiro, medidas e prévias, só com --with-body-photo.
// O destino precisa estar vazio. Se parar no meio, rode de novo: os ids da cópia
// são sempre os mesmos, então nada fica repetido.
//
// Variáveis de ambiente: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.

import { createClient, type User } from "@supabase/supabase-js";
import { WARDROBE_BUCKET, originalPath, preparedPath, userFolder } from "@vesto/domain";

type Row = Record<string, unknown>;

const PAGE = 500;

function fail(message: string): never {
  console.error(message);
  Deno.exit(2);
}

function option(name: string): string {
  const index = Deno.args.indexOf(name);
  return (index >= 0 && Deno.args[index + 1]) || fail(`Informe ${name} com o e-mail ou o id da conta.`);
}

const url = Deno.env.get("SUPABASE_URL") || fail("Defina SUPABASE_URL antes de rodar.");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || fail("Defina SUPABASE_SERVICE_ROLE_KEY antes de rodar.");
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const storage = admin.storage.from(WARDROBE_BUCKET);
const apply = Deno.args.includes("--apply");
const withBodyPhoto = Deno.args.includes("--with-body-photo");

function check<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

async function findUser(value: string): Promise<User> {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listar contas: ${error.message}`);
    const users: User[] = data.users;
    const user = users.find((u) => u.id === value || u.email?.toLowerCase() === value.toLowerCase());
    if (user) return user;
    if (users.length < 200) fail(`Nenhuma conta para "${value}". Veja a lista com migrate-account.ts --list.`);
  }
}

async function loadRows(table: string, column: string, value: string, order = "id"): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const data: Row[] = check(`ler ${table}`, await admin.from(table).select("*").eq(column, value).order(order).range(from, from + PAGE - 1)) ?? [];
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

async function listFiles(root: string): Promise<Set<string>> {
  const files = new Set<string>();
  const pending = [root];
  for (let dir = pending.pop(); dir !== undefined; dir = pending.pop()) {
    for (let offset = 0; ; offset += PAGE) {
      const entries = check(`listar ${dir}`, await storage.list(dir, { limit: PAGE, offset })) ?? [];
      for (const entry of entries) {
        if (entry.id === null) pending.push(`${dir}/${entry.name}`);
        else files.add(`${dir}/${entry.name}`);
      }
      if (entries.length < PAGE) break;
    }
  }
  return files;
}

const source = await findUser(option("--from"));
const target = await findUser(option("--to"));
if (source.id === target.id) fail("Origem e destino são a mesma conta.");
console.log(`Origem:  ${source.email}  ${source.id}\nDestino: ${target.email}  ${target.id}\n`);

const ready = (row: Row) => row.status === "READY";
const items = (await loadRows("wardrobe_items", "user_id", source.id)).filter(ready);
const looks = await loadRows("looks", "user_id", source.id);
const usedGenerations = new Set(looks.map((l) => l.generation_id));
const generations = (await loadRows("look_generations", "user_id", source.id)).filter((g) => usedGenerations.has(g.id));
const categories = await loadRows("look_categories", "user_id", source.id);
const wishes = (await loadRows("wishlist_items", "user_id", source.id)).filter(ready);
const previews = withBodyPhoto ? (await loadRows("tryon_previews", "user_id", source.id)).filter(ready) : [];
const [profile] = await loadRows("profiles", "user_id", source.id, "user_id");
const [tryon] = withBodyPhoto ? await loadRows("tryon_profiles", "user_id", source.id, "user_id") : [];

const lookItems: Row[] = [];
const links: Row[] = [];
const itemIds = new Set(items.map((i) => i.id));
for (const look of looks) {
  lookItems.push(...(await loadRows("look_items", "look_id", String(look.id), "item_id")).filter((li) => itemIds.has(li.item_id)));
  links.push(...(await loadRows("look_category_links", "look_id", String(look.id), "category_id")));
}

// Ids novos e sempre iguais para o mesmo par de contas.
const ids = new Map<string, string>([[source.id, target.id]]);
for (const row of [...items, ...looks, ...generations, ...categories, ...wishes, ...previews]) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${target.id}:${row.id}`)));
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  ids.set(String(row.id), hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"));
}
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const remapText = (text: string) => text.replace(UUID, (id) => ids.get(id) ?? id);
/** Troca os ids em toda a linha: chaves, caminhos de arquivo e os citados nos campos JSON. */
const remap = (row: Row): Row => JSON.parse(remapText(JSON.stringify(row)));

// Os limites mensais de IA contam as linhas do mês: a cópia entra como do mês passado.
const now = new Date();
const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const beforeThisMonth = (date: unknown) =>
  typeof date === "string" && new Date(date) >= monthStart ? new Date(monthStart.getTime() - 86_400_000).toISOString() : date;

const copiedIds = new Set(ids.values());
for (const table of ["wardrobe_items", "looks", "wishlist_items"]) {
  const strangers = (await loadRows(table, "user_id", target.id)).filter((row) => !copiedIds.has(String(row.id)));
  if (strangers.length > 0) fail(`O destino já tem conteúdo próprio (${strangers.length} em ${table}). Nada foi mudado.`);
}

// Arquivos citados pelas linhas. Da peça, vale a foto preparada (só a roupa); sem ela, vai a original.
const sourceFiles = await listFiles(userFolder(source.id));
const copies = new Map<string, string>();
const missing: string[] = [];
let rawPhotos = 0;
const addFile = (path: unknown, from = path) => {
  if (typeof path !== "string" || typeof from !== "string") return;
  if (sourceFiles.has(from)) copies.set(remapText(path), from);
  else missing.push(from);
};
for (const item of items) {
  addFile(item.cutout_path);
  addFile(item.thumbnail_path);
  const prepared = preparedPath(source.id, String(item.id));
  if (item.original_path && sourceFiles.has(prepared)) addFile(originalPath(source.id, String(item.id)), prepared);
  else if (item.original_path) {
    rawPhotos++;
    addFile(item.original_path);
  }
}
for (const row of [...wishes, ...previews]) addFile(row.image_path);
addFile(tryon?.photo_path);

console.log(`  ${items.length} peças${rawPhotos ? ` (${rawPhotos} sem foto preparada: vai a foto original, confira se não mostra nada pessoal)` : ""}`);
console.log(`  ${looks.length} looks e ${categories.length} categorias`);
console.log(`  ${wishes.length} itens da lista de desejos`);
console.log(`  DNA de estilo: ${profile ? "sim" : "a origem não tem"}`);
console.log(`  foto de corpo inteiro, medidas e prévias: ${withBodyPhoto ? `sim (${previews.length} prévias)` : "não"}`);
console.log(`  ${copies.size} arquivos`);
if (missing.length) console.log(`  ${missing.length} arquivos citados não existem na origem e serão ignorados`);

const typed = generations.map((g) => (g.request as Row | null)?.occasionText).filter(Boolean);
console.log("\nTextos que o revisor vai ver:");
for (const text of new Set([...looks.map((l) => l.name), ...categories.map((c) => c.name), ...typed, ...wishes.map((w) => w.description)].filter(Boolean))) console.log(`  - ${text}`);

if (!apply) {
  console.log("\nNada foi alterado. Rode de novo com --apply para copiar.");
  Deno.exit(0);
}

const existing = await listFiles(userFolder(target.id));
for (const [to, from] of copies) if (!existing.has(to)) check(`copiar ${from}`, await storage.copy(from, to));
console.log(`\n${copies.size} arquivos: ok`);

const save = async (table: string, rows: Row[], onConflict = "id") => {
  for (const row of rows) check(`gravar ${table}`, await admin.from(table).upsert(row, { onConflict }));
  console.log(`${rows.length} em ${table}: ok`);
};
await save("wardrobe_items", items.map((i) => ({ ...remap(i), original_path: i.original_path ? originalPath(target.id, ids.get(String(i.id))!) : null, original_filename: null, classified_at: beforeThisMonth(i.classified_at) })));
await save("look_generations", generations.map((g) => ({ ...remap(g), created_at: beforeThisMonth(g.created_at) })));
await save("looks", looks.map(remap));
await save("look_items", lookItems.map(remap), "look_id,item_id");
await save("look_categories", categories.map(remap));
await save("look_category_links", links.map(remap), "look_id,category_id");
await save("wishlist_items", wishes.map((w) => ({ ...remap(w), original_filename: null, wardrobe_item_id: itemIds.has(w.wardrobe_item_id) ? ids.get(String(w.wardrobe_item_id)) : null })));
if (profile) {
  const [current] = await loadRows("profiles", "user_id", target.id, "user_id");
  await save("profiles", [{ ...remap(profile), first_name: current?.first_name ?? null, ai_consent_at: null, ai_consent_version: null }], "user_id");
}
if (withBodyPhoto) {
  await save("tryon_previews", previews.map((p) => ({ ...remap(p), created_at: beforeThisMonth(p.created_at) })));
  if (tryon) await save("tryon_profiles", [remap(tryon)], "user_id");
}
console.log("\nCópia concluída. A conta de origem não mudou.");
