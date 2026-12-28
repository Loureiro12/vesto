// Cliente mínimo do Supabase: login por e-mail e senha e chamada das funções
// admin_* do banco. A sessão fica só na aba (sessionStorage) e é renovada
// quando o token está para vencer.
import { SUPABASE_KEY, SUPABASE_URL } from "./config.js";

const STORE = "vestory-painel-sessao";
let session = JSON.parse(sessionStorage.getItem(STORE) ?? "null");

function save(next) {
  session = next;
  if (next) sessionStorage.setItem(STORE, JSON.stringify(next));
  else sessionStorage.removeItem(STORE);
}

export class ApiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function auth(grant, body) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error_code === "invalid_credentials" ? "E-mail ou senha incorretos." : "Não foi possível entrar.", data.error_code);
  save({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
    email: data.user?.email ?? null,
  });
}

export const signedIn = () => session !== null;
export const currentEmail = () => session?.email ?? null;
export const signIn = (email, password) => auth("password", { email, password });

export async function signOut() {
  const token = session?.access_token;
  save(null);
  if (token) {
    await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
}

async function token() {
  if (!session) throw new ApiError("Sessão encerrada.", "SIGNED_OUT");
  if (session.expires_at - Date.now() < 60_000) {
    try {
      await auth("refresh_token", { refresh_token: session.refresh_token });
    } catch {
      save(null);
      throw new ApiError("Sessão encerrada.", "SIGNED_OUT");
    }
  }
  return session.access_token;
}

/** Chama uma função do banco. As admin_* recusam quem não é administrador. */
export async function rpc(name, params = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (response.status === 401) {
    save(null);
    throw new ApiError("Sessão encerrada.", "SIGNED_OUT");
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const notAdmin = data?.message === "NOT_ADMIN" || data?.code === "42501";
    throw new ApiError(notAdmin ? "Esta conta não é de administrador." : (data?.message ?? "Erro ao consultar o servidor."), notAdmin ? "NOT_ADMIN" : data?.code);
  }
  return data;
}

/** Chama uma função de borda com a sessão do painel. */
export async function callFunction(name, body = {}) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401) {
    save(null);
    throw new ApiError("Sessão encerrada.", "SIGNED_OUT");
  }
  if (!response.ok) {
    const code = data?.error?.code ?? (response.status === 404 ? "NOT_DEPLOYED" : undefined);
    throw new ApiError(data?.error?.message ?? (code === "NOT_DEPLOYED" ? "A função de envio ainda não foi publicada no servidor." : "Erro ao chamar o servidor."), code);
  }
  return data;
}
