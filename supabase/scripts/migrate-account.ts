// Passa os dados de uma conta para outra: peças, looks, categorias, prévias,
// referências, lista de desejos e as fotos de tudo isso.
//
// Uso (a partir da raiz do repositório):
//   deno run --allow-net --allow-env --config supabase/scripts/deno.json \
//     supabase/scripts/migrate-account.ts --list
//   deno run ... migrate-account.ts --from CONTA --to CONTA [--profile source] [--apply]
//
// CONTA é o e-mail ou o id do usuário. --list mostra as contas com e-mail (útil
// quando o login com Apple esconde o e-mail verdadeiro).
// Sem --apply só mostra o que seria feito.
//
// O que já existe na conta de destino fica. Perfil e DNA de estilo: vale o do
// destino se ele terminou o onboarding; --profile source troca pelo da origem.
// Foto do provador: só vai se o destino não tiver uma.
// As fotos são copiadas, e os arquivos da origem não são apagados. As linhas
// mudam de dono: depois de --apply a origem fica sem peças e looks. Se parar no
// meio, rode de novo: o script continua de onde parou.
//
// Variáveis de ambiente: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.

import { createClient, type User } from "@supabase/supabase-js";
import { WARDROBE_BUCKET, userFolder } from "@vesto/domain";

type Row = Record<string, unknown>;

const PAGE = 500;
/** Tabelas com id próprio e dono. Os caminhos de arquivo mudam junto com o dono. */
const TABLES = [
  { name: "wardrobe_items", label: "peças", paths: ["original_path", "cutout_path", "thumbnail_path"] },
  { name: "look_generations", label: "gerações de looks", paths: [] },
  { name: "looks", label: "looks", paths: [] },
  { name: "tryon_previews", label: "prévias", paths: ["image_path"] },
  { name: "style_references", label: "referências de estilo", paths: ["image_path"] },
  { name: "wishlist_items", label: "itens da lista de desejos", paths: ["image_path"] },
  { name: "store_searches", label: "buscas em lojas", paths: [] },
];

function fail(message: string): never {
  console.error(message);
  Deno.exit(2);
}

function option(name: string): string | undefined {
  const index = Deno.args.indexOf(name);
  return index >= 0 ? Deno.args[index + 1] : undefined;
}

const url = Deno.env.get("SUPABASE_URL") || fail("Defina SUPABASE_URL antes de rodar.");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || fail("Defina SUPABASE_SERVICE_ROLE_KEY antes de rodar.");
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const storage = admin.storage.from(WARDROBE_BUCKET);

function check<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

async function listUsers(): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listar contas: ${error.message}`);
    users.push(...data.users);
    if (data.users.length < 200) return users;
  }
}

/** Todas as linhas do usuário, ou null se a tabela ainda não existe no projeto. */
async function loadRows(table: string, userId: string): Promise<Row[] | null> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from(table).select("*").eq("user_id", userId).order("id").range(from, from + PAGE - 1);
    if (error?.code === "PGRST205" || error?.code === "42P01") return null;
    if (error) throw new Error(`ler ${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

async function loadOne(table: string, userId: string): Promise<Row | null> {
  return check(`ler ${table}`, await admin.from(table).select("*").eq("user_id", userId).maybeSingle());
}

async function listFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [root];
  for (let dir = pending.pop(); dir !== undefined; dir = pending.pop()) {
    for (let offset = 0; ; offset += PAGE) {
      const entries = check(`listar ${dir}`, await storage.list(dir, { limit: PAGE, offset })) ?? [];
      for (const entry of entries) (entry.id === null ? pending : files).push(`${dir}/${entry.name}`);
      if (entries.length < PAGE) break;
    }
  }
  return files;
}

const users = await listUsers();
const describe = (user: User) =>
  `${user.email || "(sem e-mail)"}  ${user.id}  ${(user.app_metadata.providers ?? []).join(", ")}  criada em ${user.created_at.slice(0, 16)}`;

if (Deno.args.includes("--list")) {
  for (const user of users.filter((u) => !u.is_anonymous)) console.log(describe(user));
  Deno.exit(0);
}

function findUser(flag: string): User {
  const value = option(flag) ?? fail(`Informe ${flag} com o e-mail ou o id da conta.`);
  const found = users.filter((u) => u.id === value || u.email?.toLowerCase() === value.toLowerCase());
  if (found.length !== 1) fail(`${flag}: ${found.length === 0 ? "nenhuma conta" : "mais de uma conta"} para "${value}". Use --list.`);
  return found[0]!;
}

const source = findUser("--from");
const target = findUser("--to");
if (source.id === target.id) fail("Origem e destino são a mesma conta.");
const profileChoice = option("--profile");
if (profileChoice !== undefined && profileChoice !== "source") fail("--profile só aceita o valor source.");
const apply = Deno.args.includes("--apply");

const sourceFolder = `${userFolder(source.id)}/`;
const targetFolder = `${userFolder(target.id)}/`;
const movePath = (path: string) => (path.startsWith(sourceFolder) ? targetFolder + path.slice(sourceFolder.length) : path);

console.log(`Origem:  ${describe(source)}\nDestino: ${describe(target)}\n`);

const plan: { table: (typeof TABLES)[number]; rows: Row[] }[] = [];
for (const table of TABLES) {
  const rows = await loadRows(table.name, source.id);
  if (rows === null) console.log(`  (a tabela ${table.name} ainda não existe neste projeto)`);
  else {
    plan.push({ table, rows });
    console.log(`  ${rows.length} ${table.label}`);
  }
}

const sourceCategories = (await loadRows("look_categories", source.id)) ?? [];
const targetCategories = (await loadRows("look_categories", target.id)) ?? [];
const sameName = (name: unknown) =>
  targetCategories.find((c) => String(c.name).trim().toLowerCase() === String(name).trim().toLowerCase());
console.log(`  ${sourceCategories.length} categorias (${sourceCategories.filter((c) => sameName(c.name)).length} com nome já usado no destino, que serão unidas)`);

const sourceProfile = await loadOne("profiles", source.id);
const targetProfile = await loadOne("profiles", target.id);
const useSourceProfile = sourceProfile !== null && (profileChoice === "source" || !targetProfile?.onboarding_completed_at);
console.log(`  perfil e DNA de estilo: ${useSourceProfile ? "vai o da origem" : "fica o do destino"}`);

const sourceTryon = await loadOne("tryon_profiles", source.id);
const targetTryon = await loadOne("tryon_profiles", target.id);
const useSourceTryon = Boolean(sourceTryon?.photo_path) && !targetTryon?.photo_path;
console.log(`  foto do provador: ${useSourceTryon ? "vai a da origem" : targetTryon?.photo_path ? "fica a do destino" : "nenhuma"}`);

// A foto da pessoa tem nome fixo: só é copiada quando o destino não tem a sua.
const personFolder = `${sourceFolder}tryon/`;
const isPersonPhoto = (path: string) => path.startsWith(personFolder) && !path.slice(personFolder.length).includes("/");
const files = (await listFiles(userFolder(source.id))).filter((path) => !isPersonPhoto(path) || (useSourceTryon && path === sourceTryon?.photo_path));
const existing = new Set(await listFiles(userFolder(target.id)));
const toCopy = files.filter((path) => !existing.has(movePath(path)));
console.log(`  ${files.length} arquivos (${toCopy.length} a copiar)`);

if (!apply) {
  console.log("\nNada foi alterado. Rode de novo com --apply para migrar.");
  Deno.exit(0);
}

// Arquivos primeiro: nenhuma linha aponta para um caminho que ainda não existe.
for (const path of toCopy) check(`copiar ${path}`, await storage.copy(path, movePath(path)));
console.log(`\n${toCopy.length} arquivos copiados.`);

for (const { table, rows } of plan) {
  for (const row of rows) {
    const patch: Row = { user_id: target.id };
    for (const column of table.paths) if (typeof row[column] === "string") patch[column] = movePath(row[column]);
    check(`mover ${table.name} ${row.id}`, await admin.from(table.name).update(patch).eq("id", row.id));
  }
  console.log(`${rows.length} ${table.label}: ok`);
}

for (const category of sourceCategories) {
  const twin = sameName(category.name);
  if (twin) {
    check("unir categoria", await admin.from("look_category_links").update({ category_id: twin.id }).eq("category_id", category.id));
    check("apagar categoria repetida", await admin.from("look_categories").delete().eq("id", category.id));
  } else {
    check("mover categoria", await admin.from("look_categories").update({ user_id: target.id }).eq("id", category.id));
  }
}
console.log(`${sourceCategories.length} categorias: ok`);

if (useSourceProfile) {
  const firstName = targetProfile?.first_name ?? sourceProfile.first_name;
  check("gravar perfil", await admin.from("profiles").upsert({ ...sourceProfile, user_id: target.id, first_name: firstName }));
  console.log("perfil e DNA de estilo: ok");
}
if (useSourceTryon) {
  const photo = movePath(String(sourceTryon!.photo_path));
  check("gravar provador", await admin.from("tryon_profiles").upsert({ ...sourceTryon, user_id: target.id, photo_path: photo }));
  console.log("foto do provador: ok");
}

console.log("\nMigração concluída. Os arquivos originais continuam na conta de origem.");
