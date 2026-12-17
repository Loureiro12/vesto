import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AiError } from "@vesto/ai";
import { publishableKey } from "./keys.ts";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(status: number, code: string, message: string, extra: object = {}): Response {
  return json({ error: { code, message }, ...extra }, status);
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export type Session = { supabase: SupabaseClient; userId: string };

/**
 * Cliente com o JWT de quem chamou: todas as leituras e escritas da função
 * passam pelas mesmas políticas de RLS que valem para o app.
 */
export async function authenticate(req: Request): Promise<Session> {
  const authorization = req.headers.get("Authorization");
  if (!authorization) throw new HttpError(401, "UNAUTHENTICATED", "Faça login para continuar.");
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, publishableKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(authorization.replace(/^Bearer\s+/i, ""));
  if (error || !data.user) throw new HttpError(401, "UNAUTHENTICATED", "Sessão inválida ou expirada.");
  return { supabase, userId: data.user.id };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "INVALID_BODY", "O corpo da requisição precisa ser JSON.");
  }
}

/** Início do mês corrente em UTC: a janela dos limites mensais. */
export function monthStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

const AI_STATUS: Record<string, number> = {
  AI_NOT_CONFIGURED: 500,
  AI_AUTH: 500,
  AI_RATE_LIMITED: 503,
  IMAGE_NOT_CONFIGURED: 500,
  IMAGE_AUTH: 500,
  IMAGE_RATE_LIMITED: 503,
};

export function aiErrorResponse(error: AiError): Response {
  return errorResponse(AI_STATUS[error.code] ?? 502, error.code, error.message);
}

/** Envolve o handler com CORS, método e tratamento de erro padronizados. */
export function serve(handler: (req: Request) => Promise<Response>): void {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return errorResponse(405, "METHOD_NOT_ALLOWED", "Use POST.");
    try {
      return await handler(req);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message);
      if (error instanceof AiError) return aiErrorResponse(error);
      console.error(error);
      return errorResponse(500, "INTERNAL", "Erro inesperado.");
    }
  });
}
