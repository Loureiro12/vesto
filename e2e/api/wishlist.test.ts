import { beforeAll, describe, expect, it } from "vitest";
import {
  AnalyzeWishResponseSchema,
  FindWishStoresResponseSchema,
  WARDROBE_BUCKET,
  WISH_COLUMNS,
  WISH_ITEM_ID,
  WISH_VERDICTS,
  parseWish,
  wishImagePath,
  type AnalyzeWishResponse,
  type ApiError,
  type FindWishStoresResponse,
  type WishRow,
} from "@vesto/domain";
import { TestUser } from "./client.ts";

// Lista de desejos, ponta a ponta contra o Supabase local: desejo por
// descrição, por foto e por link -> analyze-wish -> parecer e combinações
// gravados -> find-wish-stores. Roda com o provedor fake ou com o Claude de
// verdade; as asserções sobre texto e parecer são estruturais.

let user: TestUser;
let provider = "";
const wardrobeIds = new Set<string>();

async function addWish(fields: Record<string, unknown>): Promise<string> {
  const { data, error } = await user.supabase.from("wishlist_items").insert(fields).select("id").single<{ id: string }>();
  if (error) throw new Error(`insert: ${error.message}`);
  return data.id;
}

async function wish(id: string, client = user): Promise<WishRow | null> {
  const { data, error } = await client.supabase.from("wishlist_items").select(WISH_COLUMNS).eq("id", id).maybeSingle<WishRow>();
  if (error) throw new Error(error.message);
  return data;
}

const analyze = (wishId: string, as = user) => as.call<AnalyzeWishResponse>("analyze-wish", { wishId });

beforeAll(async () => {
  user = await TestUser.create();
  // Este arquivo faz mais análises do que o plano Grátis permite no mês; os limites têm teste próprio em plans.test.ts.
  await user.makePremium();
  for (const filename of ["polo.jpg", "chino.jpg", "jeans.jpg", "tenis.jpg"]) {
    const itemId = await user.uploadPhoto(filename);
    expect((await user.classify(itemId)).status).toBe(200);
    await user.confirm(itemId);
    wardrobeIds.add(itemId);
  }
});

describe("análise do desejo", () => {
  it("recusa chamada sem sessão e corpo inválido", async () => {
    expect((await user.call("analyze-wish", { wishId: crypto.randomUUID() }, { authenticated: false })).status).toBe(401);
    expect((await user.call("analyze-wish", {})).status).toBe(400);
    expect((await analyze(crypto.randomUUID())).status).toBe(404);
  });

  it("analisa um desejo descrito em texto e grava parecer, medidas e combinações", async () => {
    const id = await addWish({ source: "TEXT", description: "Loafer marrom de couro" });
    const { status, body } = await analyze(id);
    expect(status, JSON.stringify(body)).toBe(200);
    expect(AnalyzeWishResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ wishId: id, status: "READY", failureReason: null });
    expect(WISH_VERDICTS).toContain(body.verdict);
    provider = body.provider;

    const row = (await wish(id))!;
    expect(row.status).toBe("READY");
    expect(row.verdict).toBe(body.verdict);
    expect(row.analyzed_at).not.toBeNull();
    const { attributes, fit, analysis } = parseWish(row);
    expect(attributes?.category).toBe("FOOTWEAR");
    expect(fit).toMatchObject({ wardrobeCount: 4, pairTotal: 3 });
    expect(fit!.pairCount).toBeGreaterThan(0);
    expect(analysis!.headline.length).toBeGreaterThan(0);
    expect(analysis!.searchQuery.length).toBeGreaterThan(0);
    // Toda combinação gravada usa a peça desejada e só peças do guarda-roupa dele.
    expect(analysis!.outfits.length).toBeGreaterThan(0);
    for (const outfit of analysis!.outfits) {
      expect(outfit.items.filter((i) => i.itemId === WISH_ITEM_ID)).toHaveLength(1);
      for (const item of outfit.items) {
        if (item.itemId !== WISH_ITEM_ID) expect(wardrobeIds.has(item.itemId), item.itemId).toBe(true);
      }
    }
    console.info(`provedor de IA: ${provider}; parecer: ${row.verdict}; nota ${fit!.score}`);
  });

  it("analisa um desejo enviado por foto", async () => {
    const id = await addWish({ source: "PHOTO", original_filename: "camisa-linho.jpg" });
    const path = wishImagePath(user.userId, id);
    await user.uploadFixture("camisa-linho.jpg", path);
    await user.supabase.from("wishlist_items").update({ image_path: path }).eq("id", id);
    const { status, body } = await analyze(id);
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.status).toBe("READY");
    expect(parseWish((await wish(id))!).attributes?.category).toBe("TOP");
  });

  it("link que não pôde ser lido: usa a descrição, e sem ela pede outra forma", async () => {
    const withText = await addWish({ source: "LINK", product_url: "https://loja.invalid/p/1", description: "Jaqueta bomber verde-oliva" });
    const ok = await analyze(withText);
    expect(ok.body.status, JSON.stringify(ok.body)).toBe("READY");
    expect(parseWish((await wish(withText))!).attributes?.category).toBe("OUTERWEAR");

    const onlyLink = await addWish({ source: "LINK", product_url: "http://127.0.0.1:54321/rest/v1/" });
    const failed = await analyze(onlyLink);
    expect(failed.status).toBe(200);
    expect(failed.body.status).toBe("FAILED");
    expect((await wish(onlyLink))!.failure_reason).toContain("link");
  });

  it("marca como FAILED o que não é uma peça", async () => {
    if (provider !== "fake") return;
    const id = await addWish({ source: "TEXT", description: "não é roupa" });
    const { body } = await analyze(id);
    expect(body).toMatchObject({ status: "FAILED", verdict: null });
    expect((await wish(id))!.status).toBe("FAILED");
  });

  it("um usuário não lê nem analisa o desejo de outro", async () => {
    const id = await addWish({ source: "TEXT", description: "Camiseta preta" });
    const other = await TestUser.create();
    expect(await wish(id, other)).toBeNull();
    expect((await analyze(id, other)).status).toBe(404);
    const { data } = await other.supabase.storage.from(WARDROBE_BUCKET).download(wishImagePath(user.userId, id));
    expect(data).toBeNull();
  });
});

describe("busca em lojas", () => {
  it("só busca depois da análise", async () => {
    const id = await addWish({ source: "TEXT", description: "Camiseta preta" });
    const { status, body } = await user.call<ApiError>("find-wish-stores", { wishId: id });
    expect(status).toBe(409);
    expect(body.error.code).toBe("WISH_NOT_READY");
  });

  it("grava as ofertas encontradas e conta a busca no mês", async () => {
    const id = await addWish({ source: "TEXT", description: "Camisa de linho off-white" });
    expect((await analyze(id)).body.status).toBe("READY");
    const { status, body } = await user.call<FindWishStoresResponse>("find-wish-stores", { wishId: id });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(FindWishStoresResponseSchema.safeParse(body).success).toBe(true);
    expect(body.usage.used).toBe(1);
    for (const offer of body.offers) expect(offer.url).toMatch(/^https?:\/\//);

    const row = (await wish(id))!;
    expect(row.stores_status).toBe("READY");
    expect(row.stores_searched_at).not.toBeNull();
    expect(parseWish(row).stores).toEqual(body.offers);
    if (provider === "fake") expect(body.offers).toHaveLength(2);

    // A contagem não é apagável por quem usa o app.
    await user.supabase.from("usage_events").delete().eq("user_id", user.userId);
    const { count } = await user.supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("kind", "STORE_SEARCH");
    expect(count).toBe(1);
  });
});
