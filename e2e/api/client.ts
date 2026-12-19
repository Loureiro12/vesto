import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import {
  ITEM_COLUMNS,
  WARDROBE_BUCKET,
  originalPath,
  tryonCandidatePath,
  type ClassifyItemResponse,
  type GenerateLooksInput,
  type WardrobeItemRow,
} from "@vesto/domain";
import { loadEnv } from "./env.ts";
import { waitForCode } from "./mail.ts";

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures");
const env = loadEnv();

export type ApiResult<T> = { status: number; body: T };

/** Cliente com a chave secreta do Supabase local, só para preparar e conferir cenários. */
export function adminClient(): SupabaseClient {
  if (!env.serviceKey) throw new Error("Sem a chave secreta do Supabase local (SERVICE_ROLE_KEY em `supabase status`).");
  return createClient(env.url, env.serviceKey, { auth: { persistSession: false }, realtime: { transport: WebSocket as never } });
}

export const functionsUrl = (fn: string) => `${env.url}/functions/v1/${fn}`;

/** Um usuário anônimo novo, com os mesmos passos que o app executa. */
export class TestUser {
  private constructor(
    readonly supabase: SupabaseClient,
    readonly userId: string,
    private readonly accessToken: string,
  ) {}

  static async create(): Promise<TestUser> {
    const supabase = createClient(env.url, env.anonKey, {
      auth: { persistSession: false },
      // O Node 20 não tem WebSocket nativo, e o cliente exige um mesmo sem usar Realtime.
      realtime: { transport: WebSocket as never },
    });
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error || !data.session || !data.user) throw new Error(`Login anônimo falhou: ${error?.message}`);
    return new TestUser(supabase, data.user.id, data.session.access_token);
  }

  /** Conta com e-mail e senha, como a tela 09 cria. */
  static async createWithEmail(): Promise<TestUser & { email: string; password: string }> {
    const supabase = createClient(env.url, env.anonKey, {
      auth: { persistSession: false },
      realtime: { transport: WebSocket as never },
    });
    const email = `teste-${crypto.randomUUID()}@vesto.test`;
    const password = "senha-de-teste-123";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw new Error(`Cadastro falhou: ${signUp.error.message}`);
    // O projeto exige confirmar o e-mail: a sessão só existe depois do código.
    const { data, error } = await supabase.auth.verifyOtp({ email, token: await waitForCode(email), type: "signup" });
    if (error || !data.session || !data.user) throw new Error(`Confirmação falhou: ${error?.message ?? "sem sessão"}`);
    return Object.assign(new TestUser(supabase, data.user.id, data.session.access_token), { email, password });
  }

  /** Cliente novo, sem sessão, para tentar entrar com e-mail e senha. */
  static anonymousClient(): SupabaseClient {
    return createClient(env.url, env.anonKey, { auth: { persistSession: false }, realtime: { transport: WebSocket as never } });
  }

  /** Envia um arquivo de fixture para um caminho do bucket. */
  async uploadFixture(filename: string, objectPath: string): Promise<void> {
    const { error } = await this.supabase.storage
      .from(WARDROBE_BUCKET)
      .upload(objectPath, await readFile(path.join(fixtures, filename)), { contentType: "image/jpeg", upsert: true });
    if (error) throw new Error(`upload: ${error.message}`);
  }

  /** Dá Premium ao usuário direto no banco, como o aviso do RevenueCat faria. */
  async makePremium(): Promise<void> {
    const { error } = await adminClient()
      .from("subscriptions")
      .upsert({ user_id: this.userId, plan: "PREMIUM", status: "ACTIVE", period_ends_at: new Date(Date.now() + 30 * 86400000).toISOString(), will_renew: true });
    if (error) throw new Error(`Não foi possível dar Premium: ${error.message}`);
  }

  /** Chama uma Edge Function e devolve status e corpo, sem lançar em 4xx/5xx. */
  async call<T>(fn: string, body: unknown, options: { authenticated?: boolean } = {}): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { "Content-Type": "application/json", apikey: env.anonKey };
    if (options.authenticated !== false) headers.Authorization = `Bearer ${this.accessToken}`;
    const response = await fetch(`${env.url}/functions/v1/${fn}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as T };
  }

  /** Cria a peça, envia a foto ao Storage e deixa em QUEUED (telas 14 e 15). */
  async uploadPhoto(filename: string): Promise<string> {
    const { data: created, error: insertError } = await this.supabase
      .from("wardrobe_items")
      .insert({ original_filename: filename })
      .select("id")
      .single<{ id: string }>();
    if (insertError) throw new Error(`insert: ${insertError.message}`);

    const objectPath = originalPath(this.userId, created.id);
    const { error: uploadError } = await this.supabase.storage
      .from(WARDROBE_BUCKET)
      .upload(objectPath, await readFile(path.join(fixtures, filename)), { contentType: "image/jpeg" });
    if (uploadError) throw new Error(`upload: ${uploadError.message}`);

    const { error: updateError } = await this.supabase
      .from("wardrobe_items")
      .update({ original_path: objectPath, status: "QUEUED" })
      .eq("id", created.id);
    if (updateError) throw new Error(`update: ${updateError.message}`);
    return created.id;
  }

  classify(itemId: string) {
    return this.call<ClassifyItemResponse>("classify-item", { itemId });
  }

  generate<T>(request: GenerateLooksInput | Record<string, unknown>) {
    return this.call<T>("generate-looks", request);
  }

  async item(itemId: string): Promise<WardrobeItemRow | null> {
    const { data, error } = await this.supabase
      .from("wardrobe_items")
      .select(ITEM_COLUMNS)
      .eq("id", itemId)
      .maybeSingle<WardrobeItemRow>();
    if (error) throw new Error(error.message);
    return data;
  }

  /** Envia a foto candidata do provador (tela 28). */
  async uploadPersonPhoto(filename: string): Promise<void> {
    const { error } = await this.supabase.storage
      .from(WARDROBE_BUCKET)
      .upload(tryonCandidatePath(this.userId), await readFile(path.join(fixtures, filename)), {
        contentType: "image/jpeg",
        upsert: true,
      });
    if (error) throw new Error(`upload: ${error.message}`);
  }

  /** "Confirmar e salvar" da tela 16. */
  async confirm(itemId: string, patch: Record<string, unknown> = {}): Promise<void> {
    const { error } = await this.supabase
      .from("wardrobe_items")
      .update({ ...patch, status: "READY", confirmed_at: new Date().toISOString() })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
  }
}
