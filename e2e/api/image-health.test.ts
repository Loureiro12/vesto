import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestUser, adminClient } from "./client.ts";

// Aviso do painel quando o gerador de imagens falha, e o botão que refaz as
// imagens. O fluxo completo precisa das funções apontadas para um Gemini de
// mentira, que este teste sobe na porta abaixo:
//   IMAGE_PROVIDER vazio, GEMINI_API_KEY=teste, CUTOUT_SERVICE_URL vazio e
//   GEMINI_BASE_URL=http://host.docker.internal:8899
//   RESEND_API_KEY=teste, ALERT_EMAIL_TO=a@example.com,b@example.com e
//   RESEND_BASE_URL=http://host.docker.internal:8899
// Rode com IMAGE_MOCK=1. Sem isso, só as permissões são testadas.

const PORT = 8899;
const CAP = "Your project has exceeded its monthly spending cap.";
type Health = { failing: boolean; code: string | null; message: string | null; pending_items: number; pending_users: number; tryon_failures: number };
type Batch = { run: string; prepared: number; failed: number; stopped: { code: string } | null; done: boolean };

const admin = adminClient();

describe("aviso das imagens: acesso", () => {
  it("recusa quem não é administrador", async () => {
    const user = await TestUser.create();
    expect((await user.supabase.rpc("admin_image_health")).error?.message).toBe("NOT_ADMIN");
    expect((await user.supabase.rpc("claim_item_images", { p_run: new Date().toISOString(), p_limit: 3 })).error).not.toBeNull();
    expect((await user.supabase.rpc("pending_item_images")).error).not.toBeNull();
    expect((await user.supabase.from("image_failures").select("id")).error).not.toBeNull();
    expect((await user.supabase.rpc("image_health")).error).not.toBeNull();
    expect((await user.supabase.rpc("claim_image_alert")).error).not.toBeNull();
    expect((await user.supabase.from("image_alerts").select("id")).error).not.toBeNull();
    expect((await user.call("test-image-alert", {})).status).toBe(403);
    expect((await user.call("retry-item-images", {})).status).toBe(403);
    expect((await user.call("retry-item-images", {}, { authenticated: false })).status).toBe(401);
  });
});

describe.skipIf(!process.env.IMAGE_MOCK)("aviso das imagens: falha, aviso e refazer", () => {
  let server: Server;
  let user: TestUser;
  let mode: "ok" | "cap" | "down" = "cap";
  let calls = 0;
  let mailDown = false;
  const mails: { to: string[]; subject: string; text: string; html: string }[] = [];
  /** O e-mail sai depois da resposta ao app: espera chegar, e dá tempo de um a mais aparecer. */
  const settledMails = async () => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    return mails.length;
  };
  const fixture = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/polo.jpg")).toString("base64");
  const health = async () => (await user.supabase.rpc("admin_image_health")).data as Health;
  const retry = async (run?: string) => (await user.call<Batch>("retry-item-images", run ? { run } : {})).body;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk)).on("end", () => {
        if (req.url === "/emails") {
          if (!mailDown) mails.push(JSON.parse(Buffer.concat(chunks).toString()));
          return void res.writeHead(mailDown ? 500 : 200, { "Content-Type": "application/json" }).end("{}");
        }
        calls++;
        const [status, body] =
          mode === "cap"
            ? [429, { error: { message: CAP } }]
            : mode === "down"
              ? [503, { error: { message: "unavailable" } }]
              : [200, { steps: [{ type: "model_output", content: [{ type: "image", mime_type: "image/jpeg", data: fixture }] }] }];
        res.writeHead(status as number, { "Content-Type": "application/json" }).end(JSON.stringify(body));
      });
    });
    await new Promise<void>((resolve) => server.listen(PORT, resolve));
    // Sobras de outras rodadas mudariam as contagens.
    await admin.from("image_failures").delete().not("id", "is", null);
    await admin.from("image_alerts").delete().not("id", "is", null);
    user = await TestUser.create();
    await user.makePremium();
    expect((await admin.from("admins").insert({ user_id: user.userId })).error).toBeNull();
  });

  afterAll(async () => {
    await admin.auth.admin.deleteUser(user.userId);
    await new Promise((resolve) => server.close(resolve));
  });

  const items: string[] = [];

  it("se o e-mail não sai, tenta de novo na falha seguinte", async () => {
    mailDown = true;
    const id = await user.uploadPhoto("polo.jpg");
    await user.classify(id);
    expect(await settledMails()).toBe(0);
    expect((await admin.from("image_alerts").select("id")).data).toHaveLength(0);
    mailDown = false;
    await admin.from("wardrobe_items").delete().eq("id", id);
  });

  it("registra o motivo quando o limite de gastos barra a imagem", async () => {
    for (const photo of ["polo.jpg", "jeans.jpg", "tenis.jpg", "chino.jpg"]) {
      const id = await user.uploadPhoto(photo);
      expect((await user.classify(id)).body.status).toBe("REVIEW_REQUIRED");
      items.push(id);
    }
    expect(await health()).toMatchObject({ failing: true, code: "IMAGE_RATE_LIMITED", pending_items: 4, pending_users: 1 });
    expect((await health()).message).toContain("spending cap");
  });

  it("manda um e-mail só, com o motivo e sem dados de cliente", async () => {
    expect(await settledMails()).toBe(1);
    expect(mails[0]!.to).toEqual(["a@example.com", "b@example.com"]);
    expect(mails[0]!.text).toContain("limite mensal de gastos");
    expect(mails[0]!.html).toContain("https://aistudio.google.com/spend");
    expect(mails[0]!.text + mails[0]!.html).not.toContain(user.userId);
  });

  it("lembra depois de 24 horas de queda", async () => {
    await admin.from("image_alerts").update({ created_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).not("id", "is", null);
    const id = await user.uploadPhoto("loafer.jpg");
    await user.classify(id);
    expect(await settledMails()).toBe(2);
    await admin.from("wardrobe_items").delete().eq("id", id);
  });

  it("envia o e-mail de teste pelo painel", async () => {
    const { status, body } = await user.call<{ recipients: number }>("test-image-alert", {});
    expect(status).toBe(200);
    expect(body.recipients).toBe(2);
    expect(mails.at(-1)!.subject).toContain("Teste");
  });

  it("para no primeiro lote se o limite continua atingido", async () => {
    calls = 0;
    expect(await retry()).toMatchObject({ prepared: 0, failed: 3, done: true, stopped: { code: "IMAGE_RATE_LIMITED" } });
    expect(calls).toBe(3);
    expect(await health()).toMatchObject({ failing: true, pending_items: 4 });
  });

  it("para quando o lote inteiro cai no fornecedor", async () => {
    mode = "down";
    expect(await retry()).toMatchObject({ failed: 3, done: true, stopped: { code: "IMAGE_UPSTREAM" } });
  });

  it("refaz cada peça uma vez só, mesmo com dois cliques juntos", async () => {
    mode = "ok";
    calls = 0;
    const [a, b] = await Promise.all([retry(), retry()]);
    expect(a.prepared + b.prepared).toBe(4);
    expect(calls).toBe(4);
    expect(await health()).toMatchObject({ failing: false, pending_items: 0 });
    for (const id of items) expect((await user.item(id))!.cutout_path).not.toBeNull();
  });

  it("não refaz a peça em que a pessoa escolheu a foto original", async () => {
    await user.supabase.from("wardrobe_items").update({ cutout_path: null, thumbnail_path: null }).eq("id", items[0]!);
    expect(await health()).toMatchObject({ failing: false, pending_items: 0 });
    calls = 0;
    expect(await retry()).toMatchObject({ prepared: 0, failed: 0, done: true });
    expect(calls).toBe(0);
  });

  it("cadastro que volta a funcionar não deixa aviso", async () => {
    const id = await user.uploadPhoto("loafer.jpg");
    await user.classify(id);
    expect((await user.item(id))!.cutout_path).not.toBeNull();
    expect(await health()).toMatchObject({ failing: false, pending_items: 0 });
  });
});
