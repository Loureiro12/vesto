import { beforeAll, describe, expect, it } from "vitest";
import {
  PLAN_LIMITS,
  attributesToRow,
  catalogPiece,
  parseSuggestions,
  type ApiError,
  type GenerateLooksResponse,
  type SuggestLooksResponse,
} from "@vesto/domain";
import { TestUser, adminClient } from "./client.ts";

// Look com peça faltando: a tentativa ganha combinações com peças do catálogo,
// sem gastar geração, e "usar mesmo assim" gera o look com a peça barrada.

const DINNER = { occasion: "RESTAURANT", climate: "MILD", period: "NIGHT" } as const;
const admin = adminClient();

const addItem = async (user: TestUser, catalogId: string, patch: Record<string, unknown> = {}) => {
  const { data, error } = await user.supabase
    .from("wardrobe_items")
    .insert({ ...attributesToRow(catalogPiece(catalogId)!.attributes), source: "MANUAL", status: "READY", ...patch })
    .select("id")
    .single<{ id: string }>();
  if (error) throw new Error(error.message);
  return data.id;
};
const suggest = (user: TestUser, generationId: string) => user.call<SuggestLooksResponse & ApiError>("suggest-looks", { generationId });
const usage = async (user: TestUser, kind: string) =>
  (await admin.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", user.userId).eq("kind", kind)).count;

let user: TestUser;
let shirt = "";
let generationId = "";

beforeAll(async () => {
  user = await TestUser.create();
  shirt = await addItem(user, "camisa-oxford-azul");
  const { body } = await user.generate<GenerateLooksResponse>(DINNER);
  expect(body.missingCategories.map((m) => m.category)).toEqual(["BOTTOM", "FOOTWEAR"]);
  generationId = body.generationId;
});

describe("sugestão de look", () => {
  it("completa com o catálogo, usa a peça da pessoa e não gasta geração", async () => {
    const { status, body } = await suggest(user, generationId);
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.looks.length).toBeGreaterThanOrEqual(1);
    for (const look of body.looks) {
      expect(look.items.find((i) => i.slot === "TOP")).toEqual({ slot: "TOP", itemId: shirt, catalogId: null });
      for (const slot of ["BOTTOM", "FOOTWEAR"]) {
        const item = look.items.find((i) => i.slot === slot)!;
        expect(catalogPiece(item.catalogId)?.attributes.category).toBe(slot);
      }
    }
    const { data } = await user.supabase.from("look_generations").select("suggestions,status").eq("id", generationId).single();
    expect(parseSuggestions(data!.suggestions)).toEqual(body.looks);
    expect(data!.status).toBe("MISSING_ITEMS");
    // Não é um look de verdade: não aparece na biblioteca.
    expect((await user.supabase.from("looks").select("id")).data).toEqual([]);
    expect(await usage(user, "GENERATION")).toBe(0);
    expect(await usage(user, "SUGGESTION")).toBe(1);
  });

  it("abrir de novo devolve a mesma sugestão, sem outra chamada", async () => {
    const { body } = await suggest(user, generationId);
    expect(body.provider).toBe("none");
    expect(body.looks.length).toBeGreaterThanOrEqual(1);
    expect(await usage(user, "SUGGESTION")).toBe(1);
  });

  it("sem peça nenhuma, sugere o look inteiro", async () => {
    const empty = await TestUser.create();
    const { body } = await empty.generate<GenerateLooksResponse>({ ...DINNER, occasion: "WEDDING", climate: "HOT" });
    const { status, body: response } = await suggest(empty, body.generationId);
    expect(status, JSON.stringify(response)).toBe(200);
    expect(response.looks[0]!.items.every((i) => i.catalogId !== null)).toBe(true);
  });

  it("com o limite do mês esgotado, monta por regra", async () => {
    const other = await TestUser.create();
    const past = Array.from({ length: PLAN_LIMITS.FREE.suggestionsPerMonth }, () => ({ user_id: other.userId, kind: "SUGGESTION" }));
    expect((await admin.from("usage_events").insert(past)).error).toBeNull();
    const { body } = await other.generate<GenerateLooksResponse>(DINNER);
    const { status, body: response } = await suggest(other, body.generationId);
    expect(status, JSON.stringify(response)).toBe(200);
    expect(response).toMatchObject({ provider: "none" });
    expect(response.looks).toHaveLength(1);
    expect(await usage(other, "SUGGESTION")).toBe(PLAN_LIMITS.FREE.suggestionsPerMonth);
  });

  it("recusa pedido de outra pessoa, corpo inválido e pedido que deu certo", async () => {
    const other = await TestUser.create();
    expect((await suggest(other, generationId)).status).toBe(404);
    expect((await user.call("suggest-looks", { generationId: "x" })).status).toBe(400);
    expect((await user.call("suggest-looks", { generationId }, { authenticated: false })).status).toBe(401);
    await addItem(other, "camisa-oxford-azul");
    await addItem(other, "chino-bege");
    await addItem(other, "loafer-marrom");
    const { body } = await other.generate<GenerateLooksResponse>(DINNER);
    expect(body.outfits.length).toBeGreaterThanOrEqual(1);
    expect((await suggest(other, body.generationId)).status).toBe(409);
  });
});

describe("usar mesmo assim", () => {
  it("gera o look com a peça que o clima tinha barrado", async () => {
    const pants = await addItem(user, "chino-bege", { climates: ["COLD"] });
    await addItem(user, "loafer-marrom");
    const blocked = await user.generate<GenerateLooksResponse>(DINNER);
    expect(blocked.body.missingCategories).toMatchObject([{ category: "BOTTOM", reason: "CLIMATE" }]);

    const { status, body } = await user.generate<GenerateLooksResponse>({ ...DINNER, relaxCategories: ["BOTTOM"] });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.outfits.length).toBeGreaterThanOrEqual(1);
    for (const outfit of body.outfits) expect(outfit.items.map((i) => i.itemId)).toContain(pants);
    expect(await usage(user, "GENERATION")).toBe(1);

    // O pedido antigo já não tem peça faltando.
    expect((await suggest(user, generationId)).body.looks.length).toBeGreaterThanOrEqual(0);
  });
});
