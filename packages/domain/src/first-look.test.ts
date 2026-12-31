import { describe, expect, it } from "vitest";
import {
  CATALOG,
  GenerateLooksRequestSchema,
  REQUIRED_SLOTS,
  catalogByStyle,
  catalogPiece,
  cutoutOf,
  firstLookRequest,
  isExample,
  selectCandidates,
  shortPiece,
  slotsWithoutPieces,
  thumbnailOf,
  toCatalogItem,
} from "./index.ts";

const own = (...ids: string[]) => ids.map((id) => toCatalogItem(catalogPiece(id)!));
const now = { climate: "HOT", period: "MORNING" } as const;

describe("primeiro look", () => {
  it("diz quais categorias ainda não têm peça", () => {
    expect(slotsWithoutPieces([])).toEqual(["TOP", "BOTTOM", "FOOTWEAR"]);
    expect(slotsWithoutPieces(own("polo-marinho", "tenis-branco"))).toEqual(["BOTTOM"]);
  });

  it("põe na frente as peças do estilo desejado, sem perder nenhuma", () => {
    for (const slot of REQUIRED_SLOTS) {
      const sporty = catalogByStyle(slot, { SPORTY: 1 });
      expect(sporty).toHaveLength(CATALOG.filter((p) => p.attributes.category === slot).length);
      expect(sporty[0]!.attributes.styleAffinities.SPORTY ?? 0).toBeGreaterThanOrEqual(0.6);
    }
    expect(catalogByStyle("TOP", null)[0]!.id).toBe("camiseta-branca");
  });

  it("usa a primeira ocasião da rotina que as peças atendem", () => {
    const smart = own("camisa-oxford-azul", "chino-bege", "loafer-marrom");
    expect(firstLookRequest(smart, ["GYM", "RESTAURANTS", "OFFICE"], now)).toEqual({ climate: "HOT", occasion: "RESTAURANT", period: "NIGHT" });
    const basic = own("camiseta-branca", "bermuda-bege", "tenis-branco");
    expect(firstLookRequest(basic, ["MEETINGS"], now).occasion).toBe("EVERYDAY");
  });

  it("com uma peça de cada tipo, nunca falta peça, qualquer que seja a escolha", () => {
    const by = (slot: string) => CATALOG.filter((p) => p.attributes.category === slot);
    for (const top of by("TOP"))
      for (const bottom of by("BOTTOM"))
        for (const shoes of by("FOOTWEAR"))
          for (const climate of ["HOT", "COLD"] as const) {
            const items = own(top.id, bottom.id, shoes.id);
            const request = GenerateLooksRequestSchema.parse(firstLookRequest(items, ["MEETINGS", "PARTIES"], { climate, period: "NIGHT" }));
            expect(selectCandidates(items, request).missingCategories).toEqual([]);
          }
  });

  it("chama a peça pelo nome curto, com o artigo certo", () => {
    expect(shortPiece("Polo azul-marinho")).toEqual({ noun: "polo", by: "pela", my: "minha" });
    expect(shortPiece("Tênis de lona preto")).toEqual({ noun: "tênis", by: "pelo", my: "meu" });
    const masculine = new Set(["henley", "suéter", "tricô", "jeans", "chino", "jogger", "tênis", "sneaker", "loafer", "mocassim", "derby", "oxford"]);
    for (const { attributes } of CATALOG) {
      const { noun, my } = shortPiece(attributes.name);
      expect(my === "minha", noun).toBe(!masculine.has(noun));
    }
  });

  it("mostra a foto de exemplo até a pessoa enviar a dela", () => {
    const row = { original_path: null, cutout_path: null, thumbnail_path: null, catalog_id: "polo-marinho" };
    expect([thumbnailOf(row), cutoutOf(row), isExample(row)]).toEqual(["catalog:polo-marinho", "catalog:polo-marinho", true]);
    const photo = { ...row, original_path: "users/a/original.jpg" };
    expect([thumbnailOf(photo), isExample(photo)]).toEqual(["users/a/original.jpg", false]);
    expect(thumbnailOf({ ...row, catalog_id: null })).toBeNull();
  });
});
