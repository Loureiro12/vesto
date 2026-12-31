import { beforeAll, describe, expect, it } from "vitest";
import {
  GenerateLooksResponseSchema,
  WARDROBE_BUCKET,
  rowToWardrobeItem,
  validateOutfit,
  type ApiError,
  type Category,
  type GenerateLooksResponse,
  type WardrobeItem,
  PLAN_LIMITS,
} from "@vesto/domain";
import { TestUser } from "./client.ts";

// Ponta a ponta contra o Supabase local: foto -> Storage -> classify-item ->
// revisão -> generate-looks -> looks gravados. Roda com o provedor fake
// (determinístico) ou com o Claude de verdade, conforme supabase/functions/.env.
// Com o Claude, as asserções sobre texto e escolha de peças ficam estruturais.

const WARDROBE: [filename: string, category: Category][] = [
  ["camisa-linho.jpg", "TOP"],
  ["polo.jpg", "TOP"],
  ["chino.jpg", "BOTTOM"],
  ["jeans.jpg", "BOTTOM"],
  ["loafer.jpg", "FOOTWEAR"],
  ["tenis.jpg", "FOOTWEAR"],
];

const DINNER = { occasion: "RESTAURANT", climate: "MILD", period: "NIGHT", temperatureC: 24 } as const;

let user: TestUser;
let provider = "";
const ids = new Map<string, string>();

async function wardrobe(): Promise<Map<string, WardrobeItem>> {
  const items = new Map<string, WardrobeItem>();
  for (const id of ids.values()) {
    const item = rowToWardrobeItem((await user.item(id))!);
    if (item) items.set(id, item);
  }
  return items;
}

beforeAll(async () => {
  user = await TestUser.create();
});

describe("do upload da foto à revisão", () => {
  it("recusa chamada sem sessão", async () => {
    const { status } = await user.call("classify-item", { itemId: crypto.randomUUID() }, { authenticated: false });
    expect(status).toBe(401);
  });

  it("classifica cada foto e deixa a peça pronta para revisão", async () => {
    for (const [filename, category] of WARDROBE) {
      const itemId = await user.uploadPhoto(filename);
      ids.set(filename, itemId);
      expect((await user.item(itemId))?.status).toBe("QUEUED");

      const { status, body } = await user.classify(itemId);
      expect(status, JSON.stringify(body)).toBe(200);
      expect(body).toMatchObject({ itemId, status: "REVIEW_REQUIRED", failureReason: null });
      provider = body.provider;

      const row = (await user.item(itemId))!;
      expect(row.status).toBe("REVIEW_REQUIRED");
      expect(row.category, `${filename} -> ${row.subcategory}`).toBe(category);
      expect(row.ai_provider).toBe(provider);
      expect(row.classified_at).not.toBeNull();
      expect(row.confirmed_at).toBeNull();
      // Os atributos gravados passam inteiros pelo contrato do domínio.
      expect(rowToWardrobeItem(row), filename).not.toBeNull();
    }
    console.info(`provedor de IA: ${provider}`);
  });

  it("marca como FAILED a foto com mais de uma peça e a foto escura", async () => {
    for (const filename of ["varias-pecas.jpg", "escura.jpg"]) {
      const itemId = await user.uploadPhoto(filename);
      const { status, body } = await user.classify(itemId);
      expect(status, JSON.stringify(body)).toBe(200);
      expect(body.status, filename).toBe("FAILED");
      expect(body.failureReason).toBeTruthy();
      const row = (await user.item(itemId))!;
      expect(row).toMatchObject({ status: "FAILED", failure_reason: body.failureReason, name: null });
    }
  });

  it("não classifica peça inexistente nem peça já confirmada", async () => {
    expect((await user.classify(crypto.randomUUID())).status).toBe(404);
    expect((await user.call("classify-item", { itemId: "abc" })).status).toBe(400);
  });
});

describe("da revisão ao look", () => {
  it("não monta look com peças ainda não confirmadas, e a tentativa não conta no limite", async () => {
    const { status, body } = await user.generate<GenerateLooksResponse>(DINNER);
    expect(status).toBe(200);
    expect(body.outfits).toEqual([]);
    expect(body.missingCategories.map((m) => [m.category, m.reason])).toEqual([
      ["TOP", "NONE_OWNED"],
      ["BOTTOM", "NONE_OWNED"],
      ["FOOTWEAR", "NONE_OWNED"],
    ]);
    expect(body.usage).toEqual({ used: 0, limit: PLAN_LIMITS.FREE.generationsPerMonth });
  });

  it("confirma as peças na revisão, com uma correção do usuário", async () => {
    for (const [filename] of WARDROBE) await user.confirm(ids.get(filename)!);
    // O usuário corrige o nome que a IA sugeriu.
    await user.confirm(ids.get("chino.jpg")!, { name: "Chino areia" });
    const chino = (await user.item(ids.get("chino.jpg")!))!;
    expect(chino).toMatchObject({ status: "READY", name: "Chino areia" });
    expect((await user.classify(chino.id)).status).toBe(409);
  });

  it("gera até três looks só com peças do usuário e grava no banco", async () => {
    const { status, body } = await user.generate<GenerateLooksResponse>({ ...DINNER, note: "vou andar bastante" });
    expect(status, JSON.stringify(body)).toBe(200);
    const response = GenerateLooksResponseSchema.parse(body);

    expect(response.provider).toBe(provider);
    expect(response.missingCategories).toEqual([]);
    expect(response.outfits.length).toBeGreaterThanOrEqual(1);
    expect(response.outfits.length).toBeLessThanOrEqual(3);
    expect(new Set(response.outfits.map((o) => o.type)).size).toBe(response.outfits.length);
    // O primeiro look da conta não gasta o limite do mês.
    expect(response.usage).toEqual({ used: 0, limit: PLAN_LIMITS.FREE.generationsPerMonth });

    const items = await wardrobe();
    for (const outfit of response.outfits) {
      expect(validateOutfit(outfit, items), outfit.name).toEqual([]);
      expect(outfit.explanation.length).toBeGreaterThan(10);
    }

    const { data: saved } = await user.supabase
      .from("looks")
      .select("id,type,name,look_items(item_id,slot)")
      .eq("generation_id", response.generationId);
    expect(saved).toHaveLength(response.outfits.length);
    for (const outfit of response.outfits) {
      const row = saved!.find((l) => l.id === outfit.id)!;
      expect(row.look_items.map((i) => i.item_id).sort()).toEqual(outfit.items.map((i) => i.itemId).sort());
    }
  });

  it("coloca a peça obrigatória em todas as alternativas", async () => {
    const polo = ids.get("polo.jpg")!;
    const { status, body } = await user.generate<GenerateLooksResponse>({ ...DINNER, requiredItemId: polo });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.outfits.length).toBeGreaterThanOrEqual(1);
    for (const outfit of body.outfits) {
      expect(outfit.items.map((i) => i.itemId)).toContain(polo);
    }
    expect(body.usage.used).toBe(1);
  });

  it("explica o que falta em vez de inventar peça (tela 23)", async () => {
    // Loafer sujo e tênis casual demais: não sobra calçado para um casamento.
    await user.supabase.from("wardrobe_items").update({ availability: "DIRTY" }).eq("id", ids.get("loafer.jpg")!);
    await user.supabase
      .from("wardrobe_items")
      .update({ formality_min: 1, formality_max: 2 })
      .eq("id", ids.get("tenis.jpg")!);
    await user.supabase
      .from("wardrobe_items")
      .update({ formality_min: 3, formality_max: 5 })
      .in("id", [ids.get("camisa-linho.jpg")!, ids.get("chino.jpg")!]);

    const { status, body } = await user.generate<GenerateLooksResponse>({ ...DINNER, occasion: "WEDDING" });
    expect(status).toBe(200);
    expect(body.outfits).toEqual([]);
    expect(body.missingCategories).toHaveLength(1);
    expect(body.missingCategories[0]).toMatchObject({ category: "FOOTWEAR", owned: 2, reason: "UNAVAILABLE" });
    expect(body.slotOptions.find((s) => s.category === "FOOTWEAR")?.options).toBe(0);
    // Tentativa sem resultado não consome geração.
    expect(body.usage.used).toBe(1);

    const dirty = await user.generate<ApiError>({ ...DINNER, requiredItemId: ids.get("loafer.jpg")! });
    expect(dirty.status).toBe(422);
    expect(dirty.body.error.code).toBe("REQUIRED_ITEM_UNAVAILABLE");
  });

  it("aceita ocasião escrita e tipo de look, e grava os dois no pedido", async () => {
    const asked = { occasion: "OTHER" as const, occasionText: "vou para a igreja, mas quero um look mais street", style: "STREETWEAR" as const };
    const { status, body } = await user.generate<GenerateLooksResponse>({ ...DINNER, ...asked });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.outfits.length).toBeGreaterThanOrEqual(1);
    const { data } = await user.supabase.from("look_generations").select("request").eq("id", body.generationId).single();
    expect(data!.request).toMatchObject(asked);
  });

  it("valida o corpo da requisição", async () => {
    const { status, body } = await user.generate<ApiError>({ occasion: "BALADA", climate: "MILD", period: "NIGHT" });
    expect(status).toBe(400);
    expect(body.error.code).toBe("INVALID_BODY");
  });
});

describe("isolamento entre usuários", () => {
  it("outro usuário não vê, não classifica e não usa peças alheias", async () => {
    const other = await TestUser.create();
    const shirt = ids.get("camisa-linho.jpg")!;

    expect(await other.item(shirt)).toBeNull();
    expect((await other.classify(shirt)).status).toBe(404);

    const path = (await user.item(shirt))!.original_path!;
    const download = await other.supabase.storage.from(WARDROBE_BUCKET).download(path);
    expect(download.data).toBeNull();

    const required = await other.generate<ApiError>({ ...DINNER, requiredItemId: shirt });
    expect(required.status).toBe(422);
    expect(required.body.error.code).toBe("REQUIRED_ITEM_NOT_FOUND");

    const empty = await other.generate<GenerateLooksResponse>(DINNER);
    expect(empty.body.outfits).toEqual([]);
    expect(empty.body.missingCategories).toHaveLength(3);
  });
});
