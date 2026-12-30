import { beforeAll, describe, expect, it } from "vitest";
import {
  GenerateTryonResponseSchema,
  TRYON_CONSENT_VERSION,
  TryonPhotoResponseSchema,
  WARDROBE_BUCKET,
  tryonCandidatePath,
  tryonPhotoPath,
  type ApiError,
  type GenerateLooksResponse,
  type GenerateTryonResponse,
  type TryonPhotoResponse,
  PLAN_LIMITS,
} from "@vesto/domain";
import { TestUser, adminClient } from "./client.ts";

// Provador virtual de ponta a ponta: foto de corpo inteiro -> verificação ->
// consentimento -> prévia do look gravada no Storage.
// Com IMAGE_PROVIDER=fake a "prévia" é a própria foto enviada.

let user: TestUser;
let lookId: string;

const consent = { action: "confirm", consentVersion: TRYON_CONSENT_VERSION };

beforeAll(async () => {
  user = await TestUser.create();
  for (const filename of ["camisa-linho.jpg", "chino.jpg", "loafer.jpg"]) {
    const itemId = await user.uploadPhoto(filename);
    expect((await user.classify(itemId)).body.status).toBe("REVIEW_REQUIRED");
    await user.confirm(itemId);
  }
  const { body } = await user.generate<GenerateLooksResponse>({ occasion: "RESTAURANT", climate: "MILD", period: "NIGHT" });
  lookId = body.outfits[0]!.id;
});

describe("foto do provador", () => {
  it("não gera prévia antes de o usuário enviar a foto", async () => {
    const { status, body } = await user.call<ApiError>("generate-tryon", { lookId });
    expect(status).toBe(409);
    expect(body.error.code).toBe("TRYON_PHOTO_REQUIRED");
  });

  it("não confere nem confirma sem foto enviada", async () => {
    expect((await user.call("tryon-photo", { action: "check" })).status).toBe(422);
    const confirm = await user.call<ApiError>("tryon-photo", consent);
    expect(confirm.status).toBe(422);
    expect(confirm.body.error.code).toBe("PHOTO_NOT_CHECKED");
  });

  it("reprova a foto cortada e não deixa usar", async () => {
    await user.uploadPersonPhoto("pessoa-meio-corpo.jpg");
    const { status, body } = await user.call<TryonPhotoResponse>("tryon-photo", { action: "check", filename: "pessoa-meio-corpo.jpg" });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.check).toMatchObject({ fullBody: false, approved: false });
    expect(body.check.reason).toBeTruthy();

    const confirm = await user.call<ApiError>("tryon-photo", consent);
    expect(confirm.status).toBe(422);
    expect(confirm.body.error.code).toBe("PHOTO_REJECTED");
  });

  it("aprova a foto de corpo inteiro, mas exige o consentimento", async () => {
    await user.uploadPersonPhoto("pessoa.jpg");
    const { status, body } = await user.call<TryonPhotoResponse>("tryon-photo", { action: "check", filename: "pessoa.jpg" });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(TryonPhotoResponseSchema.parse(body).check).toMatchObject({
      fullBody: true,
      lighting: true,
      singlePerson: true,
      approved: true,
      reason: null,
    });

    const stale = await user.call<ApiError>("tryon-photo", { action: "confirm", consentVersion: "2020-01-01" });
    expect(stale.status).toBe(422);
    expect(stale.body.error.code).toBe("CONSENT_REQUIRED");
  });

  it("registra o consentimento e passa a usar a foto", async () => {
    const { status, body } = await user.call<TryonPhotoResponse>("tryon-photo", consent);
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.confirmed).toBe(true);

    const { data: profile } = await user.supabase.from("tryon_profiles").select("*").single();
    expect(profile).toMatchObject({
      photo_path: tryonPhotoPath(user.userId),
      consent_version: TRYON_CONSENT_VERSION,
      candidate_check: null,
    });
    expect(profile.consent_at).not.toBeNull();

    const storage = user.supabase.storage.from(WARDROBE_BUCKET);
    expect((await storage.download(tryonPhotoPath(user.userId))).data).not.toBeNull();
    // A candidata não fica guardada depois de confirmada.
    expect((await storage.download(tryonCandidatePath(user.userId))).data).toBeNull();
  });
});

describe("prévia do look em você", () => {
  it("gera a prévia, grava a imagem e conta no limite", async () => {
    const { status, body } = await user.call<GenerateTryonResponse>("generate-tryon", { lookId });
    expect(status, JSON.stringify(body)).toBe(200);
    const response = GenerateTryonResponseSchema.parse(body);
    expect(response).toMatchObject({ lookId, status: "READY", failureReason: null, usage: { used: 1, limit: PLAN_LIMITS.FREE.previewsTrial } });

    const { data: preview } = await user.supabase.from("tryon_previews").select("*").eq("id", response.previewId).single();
    expect(preview).toMatchObject({ look_id: lookId, status: "READY", ai_provider: response.provider });

    const image = await user.supabase.storage.from(WARDROBE_BUCKET).download(preview.image_path);
    expect(image.data?.size ?? 0).toBeGreaterThan(1000);
  });

  it("\"Gerar de novo\" cria outra prévia e consome mais uma", async () => {
    const { body } = await user.call<GenerateTryonResponse>("generate-tryon", { lookId });
    expect(body.usage.used).toBe(2);
    const { data } = await user.supabase.from("tryon_previews").select("id").eq("look_id", lookId);
    expect(data).toHaveLength(2);
  });

  it("com a degustação gasta, usa um crédito e não mexe na cota do plano", async () => {
    const blocked = await user.call<ApiError>("generate-tryon", { lookId });
    expect(blocked.status).toBe(429);

    const admin = adminClient();
    await admin.from("tryon_credit_ledger").insert({ user_id: user.userId, delta: 10, reason: "COURTESY" });
    const { status, body } = await user.call<GenerateTryonResponse>("generate-tryon", { lookId });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.usage).toEqual({ used: 2, limit: PLAN_LIMITS.FREE.previewsTrial });

    const { data: ledger } = await user.supabase.from("tryon_credit_ledger").select("delta");
    expect((ledger ?? []).reduce((sum, row) => sum + row.delta, 0)).toBe(9);
    const { data: events } = await user.supabase.from("usage_events").select("counted,trial").eq("kind", "TRYON").order("created_at");
    expect(events).toEqual([
      { counted: true, trial: true },
      { counted: true, trial: true },
      { counted: false, trial: false },
    ]);
  });

  it("quem assina depois da degustação começa com a cota do Premium inteira", async () => {
    const admin = adminClient();
    const setPlan = (plan: "FREE" | "PREMIUM") => admin.from("subscriptions").upsert({ user_id: user.userId, plan }, { onConflict: "user_id" });

    expect((await setPlan("PREMIUM")).error).toBeNull();
    const premium = await user.call<GenerateTryonResponse>("generate-tryon", { lookId });
    expect(premium.status, JSON.stringify(premium.body)).toBe(200);
    expect(premium.body.usage).toEqual({ used: 1, limit: PLAN_LIMITS.PREMIUM.previewsPerMonth });

    // De volta ao Grátis, a degustação já gasta não renasce.
    await admin.from("tryon_credit_ledger").delete().eq("user_id", user.userId);
    expect((await setPlan("FREE")).error).toBeNull();
    const free = await user.call<ApiError>("generate-tryon", { lookId });
    expect(free.status).toBe(429);
    expect(free.body.error.code).toBe("PREVIEW_LIMIT_REACHED");
  });

  it("valida o corpo e recusa look inexistente", async () => {
    expect((await user.call("generate-tryon", { lookId: "abc" })).status).toBe(400);
    expect((await user.call("generate-tryon", { lookId: crypto.randomUUID() })).status).toBe(404);
    expect((await user.call("generate-tryon", { lookId }, { authenticated: false })).status).toBe(401);
  });

  it("outro usuário não gera prévia do look nem vê a foto ou as prévias", async () => {
    const other = await TestUser.create();
    expect((await other.call("generate-tryon", { lookId })).status).toBe(404);
    expect((await other.supabase.from("tryon_previews").select("id")).data).toEqual([]);
    expect((await other.supabase.from("tryon_profiles").select("user_id")).data).toEqual([]);
    const photo = await other.supabase.storage.from(WARDROBE_BUCKET).download(tryonPhotoPath(user.userId));
    expect(photo.data).toBeNull();
  });
});
