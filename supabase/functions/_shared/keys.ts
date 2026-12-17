/**
 * Chaves do projeto. As novas (sb_publishable/sb_secret) chegam num JSON por
 * nome; sem elas, valem as antigas, para a função rodar com qualquer uma.
 */
function projectKey(current: string, legacy: string): string {
  const raw = Deno.env.get(current);
  const keys: Record<string, string> = raw ? JSON.parse(raw) : {};
  const key = keys.default ?? Object.values(keys)[0] ?? Deno.env.get(legacy);
  if (!key) throw new Error(`Faltam ${current} e ${legacy}.`);
  return key;
}

export const publishableKey = () => projectKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
export const secretKey = () => projectKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
