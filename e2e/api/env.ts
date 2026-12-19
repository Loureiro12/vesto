import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export type LocalEnv = {
  url: string;
  anonKey: string;
  /** Chave secreta do Supabase local, para preparar cenários (ex.: dar Premium). Ausente fora do local. */
  serviceKey?: string;
};

/**
 * Usa SUPABASE_URL e SUPABASE_ANON_KEY quando definidas (para apontar o teste
 * para outro projeto); senão pergunta ao Supabase local.
 */
export function loadEnv(): LocalEnv {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
  if (SUPABASE_URL && SUPABASE_ANON_KEY) return { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY };
  let raw: string;
  try {
    raw = execFileSync("supabase", ["status", "-o", "json"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    throw new Error("Supabase local não está rodando. Rode `pnpm supabase:start` e `pnpm functions` antes do teste.");
  }
  const status = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, string>;
  if (!status.API_URL || !status.ANON_KEY) throw new Error("`supabase status` não devolveu API_URL e ANON_KEY.");
  return { url: status.API_URL, anonKey: status.ANON_KEY, serviceKey: status.SERVICE_ROLE_KEY };
}
