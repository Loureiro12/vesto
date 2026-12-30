import { generateKeyPairSync, verify } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AI_CONSENT_VERSION, FEEDBACK_MAX, FEEDBACK_TOPICS, REPORT_REASONS } from "@vesto/domain";
import { revokeAppleToken } from "../../supabase/functions/_shared/apple.ts";
import { TestUser, adminClient } from "./client.ts";

// O que as lojas exigem: permissão de IA, denúncia e revogação da Apple.

describe("permissão de IA", () => {
  it("grava e retira a autorização no próprio perfil", async () => {
    const user = await TestUser.create();
    const profiles = () => user.supabase.from("profiles");
    await profiles().upsert({ goal: "IDENTITY" });
    expect((await profiles().select("ai_consent_at").single()).data!.ai_consent_at).toBeNull();
    const patch = { ai_consent_at: new Date().toISOString(), ai_consent_version: AI_CONSENT_VERSION };
    expect((await profiles().update(patch).eq("user_id", user.userId)).error).toBeNull();
    expect((await profiles().select("ai_consent_version").single()).data!.ai_consent_version).toBe(AI_CONSENT_VERSION);
  });
});

describe("denúncia de conteúdo", () => {
  it("aceita todos os motivos, sem deixar ler, e recusa o que é inválido", async () => {
    const user = await TestUser.create();
    const other = await TestUser.create();
    const reports = () => user.supabase.from("content_reports");
    const report = { target_type: "LOOK", target_id: crypto.randomUUID() };
    for (const reason of REPORT_REASONS) expect((await reports().insert({ ...report, reason })).error).toBeNull();
    expect((await reports().insert({ ...report, reason: "X" })).error).not.toBeNull();
    expect((await reports().insert({ ...report, reason: "OTHER", details: "x".repeat(501) })).error).not.toBeNull();
    expect((await reports().insert({ ...report, reason: "OTHER", user_id: other.userId })).error).not.toBeNull();
    expect((await reports().select("id")).error).not.toBeNull();
  });
});

describe("sugestão enviada pelo Perfil", () => {
  it("aceita todos os assuntos, sem deixar ler nem escrever por outra pessoa", async () => {
    const user = await TestUser.create();
    const other = await TestUser.create();
    const feedback = () => user.supabase.from("app_feedback");
    for (const topic of FEEDBACK_TOPICS) expect((await feedback().insert({ topic, message: "Queria mais cores", platform: "IOS", app_version: "1.2.3" })).error).toBeNull();
    expect((await feedback().insert({ topic: "X", message: "oi" })).error).not.toBeNull();
    expect((await feedback().insert({ topic: "OTHER", message: "   " })).error).not.toBeNull();
    expect((await feedback().insert({ topic: "OTHER", message: "x".repeat(FEEDBACK_MAX + 1) })).error).not.toBeNull();
    expect((await feedback().insert({ topic: "OTHER", message: "oi", user_id: other.userId })).error).not.toBeNull();
    expect((await feedback().select("id")).error).not.toBeNull();
    // A lista é só do painel.
    expect((await user.supabase.rpc("admin_feedback")).error).not.toBeNull();
    const { data } = await adminClient().from("app_feedback").select("topic").eq("user_id", user.userId);
    expect(data).toHaveLength(FEEDBACK_TOPICS.length);
  });
});

describe("revogação do Entrar com a Apple", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const calls: { path: string; fields: Record<string, string> }[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const fields = Object.fromEntries(new URLSearchParams(body));
    calls.push({ path: req.url!, fields });
    if (fields.code === "ruim") res.writeHead(400).end();
    else res.writeHead(200, { "Content-Type": "application/json" }).end(req.url === "/auth/token" ? '{"refresh_token":"r1"}' : "");
  });
  let vars: Record<string, string>;
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    vars = {
      APPLE_TEAM_ID: "TIME",
      APPLE_KEY_ID: "CHAVE",
      APPLE_CLIENT_ID: "app.vesto.poc",
      // Como chega de um secret em uma linha só.
      APPLE_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n"),
      APPLE_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    };
  });
  afterAll(() => void server.close());

  it("troca o código e revoga o token com um client secret válido", async () => {
    expect(await revokeAppleToken("bom", { get: (name) => vars[name] })).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(["/auth/token", "/auth/revoke"]);
    expect(calls[1]!.fields).toMatchObject({ token: "r1", token_type_hint: "refresh_token", client_id: "app.vesto.poc" });
    const [header, payload, signature] = calls[0]!.fields.client_secret!.split(".") as [string, string, string];
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "ES256", kid: "CHAVE" });
    expect(JSON.parse(Buffer.from(payload, "base64url").toString())).toMatchObject({ iss: "TIME", sub: "app.vesto.poc", aud: "https://appleid.apple.com" });
    const key = { key: publicKey, dsaEncoding: "ieee-p1363" as const };
    expect(verify("sha256", Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it("não faz nada sem os secrets e avisa quando a Apple recusa", async () => {
    expect(await revokeAppleToken("bom", { get: () => undefined })).toBe(false);
    await expect(revokeAppleToken("ruim", { get: (name) => vars[name] })).rejects.toThrow("400");
  });
});
