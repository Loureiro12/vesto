// Prepara a pasta public/ que a Vercel publica. Sem dependências.
// Grava js/config.js com o endereço e a chave pública do Supabase, lidos de
// SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY (variáveis do projeto na Vercel).
// A chave pública pode ir para o navegador: quem protege os dados é o login
// e a conferência de administrador feita no banco.
//
// Para rodar na sua máquina contra o Supabase local, sem definir nada, o
// build aproveita apps/mobile/.env (EXPO_PUBLIC_SUPABASE_URL e _ANON_KEY).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

function fromMobileEnv(name) {
  const path = "../mobile/.env";
  if (!existsSync(path)) return undefined;
  const line = readFileSync(path, "utf8").split("\n").find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
}

const url = process.env.SUPABASE_URL ?? fromMobileEnv("EXPO_PUBLIC_SUPABASE_URL");
const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? fromMobileEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY");
if (!url || !key) {
  console.error("Defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY (chave pública, nunca a secreta).");
  process.exit(1);
}
if (/^sb_secret_|service_role/.test(key) || key.split(".")[1]?.includes("c2VydmljZV9yb2xl")) {
  console.error("SUPABASE_PUBLISHABLE_KEY parece ser a chave secreta. Use a chave pública (publishable/anon).");
  process.exit(1);
}

rmSync("public", { recursive: true, force: true });
mkdirSync("public");
for (const pasta of ["css", "js"]) cpSync(pasta, `public/${pasta}`, { recursive: true });
cpSync("index.html", "public/index.html");
writeFileSync(
  "public/js/config.js",
  `export const SUPABASE_URL = ${JSON.stringify(url.replace(/\/+$/, ""))};\nexport const SUPABASE_KEY = ${JSON.stringify(key)};\n`,
);
console.log("Painel pronto em public/.");
