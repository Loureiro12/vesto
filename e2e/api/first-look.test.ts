import { beforeAll, describe, expect, it } from "vitest";
import {
  ITEM_COLUMNS,
  PLAN_LIMITS,
  attributesToRow,
  catalogPiece,
  firstLookRequest,
  isExample,
  originalPath,
  rowToWardrobeItem,
  type GenerateLooksResponse,
  type WardrobeItemRow,
} from "@vesto/domain";
import { TestUser } from "./client.ts";

// Primeiro look de quem acabou de criar a conta: as peças vêm da lista de
// básicas, sem foto, e a geração não gasta o limite do mês.

const PICKED = ["polo-marinho", "camiseta-branca", "jeans-azul", "tenis-branco"];
let user: TestUser;
let generationId = "";

const rows = async () => (await user.supabase.from("wardrobe_items").select(ITEM_COLUMNS).order("created_at").returns<WardrobeItemRow[]>()).data!;

beforeAll(async () => {
  user = await TestUser.create();
  const { error } = await user.supabase.from("wardrobe_items").insert(
    PICKED.map((id) => ({ ...attributesToRow(catalogPiece(id)!.attributes), source: "MANUAL", status: "READY", catalog_id: id, confirmed_at: new Date().toISOString() })),
  );
  expect(error).toBeNull();
});

describe("primeiro look", () => {
  it("sai com as peças marcadas, sem foto, e não gasta o limite", async () => {
    const items = (await rows()).map((row) => rowToWardrobeItem(row)!);
    // Reunião pede mais do que polo e jeans: ainda assim o look sai.
    const { status, body } = await user.generate<GenerateLooksResponse>(firstLookRequest(items, ["MEETINGS"], { climate: "HOT", period: "MORNING" }));
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.missingCategories).toEqual([]);
    expect(body.outfits.length).toBeGreaterThanOrEqual(1);
    expect(body.usage).toEqual({ used: 0, limit: PLAN_LIMITS.FREE.generationsPerMonth });
    generationId = body.generationId;
  });

  it("do segundo em diante, conta", async () => {
    const { body } = await user.generate<GenerateLooksResponse>({ occasion: "EVERYDAY", climate: "MILD", period: "MORNING" });
    expect(body.outfits.length).toBeGreaterThanOrEqual(1);
    expect(body.usage.used).toBe(1);
  });

  it("a foto da pessoa troca a de exemplo na mesma peça, e o look continua", async () => {
    const polo = (await rows()).find((r) => r.catalog_id === "polo-marinho")!;
    expect(isExample(polo)).toBe(true);
    await user.supabase.from("wardrobe_items").update({ status: "UPLOADING" }).eq("id", polo.id);
    const path = originalPath(user.userId, polo.id);
    await user.uploadFixture("polo.jpg", path);
    await user.supabase.from("wardrobe_items").update({ status: "QUEUED", original_path: path }).eq("id", polo.id);
    expect((await user.classify(polo.id)).status).toBe(200);
    await user.confirm(polo.id);
    const after = (await user.item(polo.id))!;
    expect(after).toMatchObject({ status: "READY", catalog_id: "polo-marinho" });
    expect(isExample(after)).toBe(false);
    const { data } = await user.supabase.from("looks").select("look_items(item_id)").eq("generation_id", generationId);
    expect(data!.flatMap((l) => l.look_items)).not.toHaveLength(0);
  });
});
