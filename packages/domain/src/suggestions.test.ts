import { describe, expect, it } from "vitest";
import {
  CATALOG,
  CLIMATES,
  DEFAULT_STYLE_PROFILE,
  ItemAttributesSchema,
  OCCASIONS,
  REQUIRED_SLOTS,
  STYLES,
  basicSuggestion,
  catalogFor,
  parseSuggestions,
  refreshSuggestions,
  selectCandidates,
  swapSuggestion,
  type GenerateLooksRequest,
  type WardrobeItem,
} from "./index.ts";

const request: GenerateLooksRequest = { occasion: "RESTAURANT", climate: "MILD", period: "NIGHT", mode: "TRANSITION", profile: DEFAULT_STYLE_PROFILE };
const own = (id: string, catalogId: string, patch: Partial<WardrobeItem> = {}): WardrobeItem => ({
  ...CATALOG.find((p) => p.id === catalogId)!.attributes,
  id,
  availability: "AVAILABLE",
  ...patch,
});

describe("catálogo de sugestões", () => {
  it("tem fichas válidas e ids únicos", () => {
    for (const p of CATALOG) expect(ItemAttributesSchema.safeParse(p.attributes).success, p.id).toBe(true);
    expect(new Set(CATALOG.map((p) => p.id)).size).toBe(CATALOG.length);
  });

  it("tem pelo menos duas opções por categoria em qualquer ocasião, clima e estilo", () => {
    for (const occasion of OCCASIONS)
      for (const climate of CLIMATES)
        for (const style of [undefined, ...STYLES])
          for (const slot of REQUIRED_SLOTS)
            expect(catalogFor({ ...request, occasion, climate, style }, [slot]).length, `${occasion} ${climate} ${style} ${slot}`).toBeGreaterThanOrEqual(2);
  });

  it("respeita cores evitadas e restrições, sem esvaziar a categoria", () => {
    const shoes = catalogFor({ ...request, occasion: "WEDDING" }, ["FOOTWEAR"], { avoidedColors: ["BROWN"], restrictions: ["NO_DRESS_SHOES"] });
    expect(shoes.map((p) => p.id)).toEqual(["loafer-preto"]);
    const all = ["BLACK", "BROWN", "WHITE", "BEIGE", "NAVY"];
    expect(catalogFor({ ...request, occasion: "WEDDING" }, ["FOOTWEAR"], { avoidedColors: all, restrictions: [] }).length).toBeGreaterThan(0);
  });
});

describe("look com peça faltando", () => {
  const shirt = own("shirt", "camisa-oxford-azul");

  it("a combinação por regra usa as peças da pessoa e completa com o catálogo", () => {
    const { missingCategories, candidates } = selectCandidates([shirt], request);
    expect(missingCategories.map((m) => m.category)).toEqual(["BOTTOM", "FOOTWEAR"]);
    const look = basicSuggestion(candidates, catalogFor(request, ["BOTTOM", "FOOTWEAR"]), request)!;
    expect(parseSuggestions([look])).toHaveLength(1);
    expect(look.items[0]).toEqual({ slot: "TOP", itemId: "shirt", catalogId: null });
    expect(look.items.slice(1).every((i) => i.itemId === null && i.catalogId)).toBe(true);
  });

  it("monta por regra também sem nenhuma peça", () => {
    const look = basicSuggestion([], catalogFor(request, REQUIRED_SLOTS), request)!;
    expect(look.items.map((i) => i.slot)).toEqual([...REQUIRED_SLOTS]);
  });

  it("a peça cadastrada depois entra no lugar da sugerida", () => {
    const look = basicSuggestion([shirt], catalogFor(request, ["BOTTOM", "FOOTWEAR"]), request)!;
    const pants = own("pants", "chino-marinho");
    const [updated] = refreshSuggestions([look], [shirt, pants]);
    expect(updated!.items.find((i) => i.slot === "BOTTOM")).toEqual({ slot: "BOTTOM", itemId: "pants", catalogId: null });
    expect(updated!.explanation).toBe("");
    // Sem mudança, o look volta igual.
    expect(refreshSuggestions([look], [shirt])).toEqual([look]);
    // A peça da pessoa sumiu e não há outra: o look não fecha mais.
    expect(refreshSuggestions([look], [])).toEqual([]);
  });

  it("não repete looks que ficaram iguais e troca uma sugestão", () => {
    const look = basicSuggestion([shirt], catalogFor(request, ["BOTTOM", "FOOTWEAR"]), request)!;
    const other = swapSuggestion({ ...look, type: "ELEGANT" }, "BOTTOM", "alfaiataria-cinza");
    expect(other.items.find((i) => i.slot === "BOTTOM")!.catalogId).toBe("alfaiataria-cinza");
    expect(refreshSuggestions([look, other], [shirt])).toHaveLength(2);
    expect(refreshSuggestions([look, other], [shirt, own("pants", "chino-marinho")])).toHaveLength(1);
  });

  it("libera só o que a pessoa aceitou usar fora do clima ou da ocasião", () => {
    const items = [shirt, own("pants", "chino-marinho", { climates: ["COLD"] }), own("shoes", "loafer-preto", { climates: ["HOT"] })];
    expect(selectCandidates(items, request).missingCategories.map((m) => [m.category, m.reason])).toEqual([["BOTTOM", "CLIMATE"], ["FOOTWEAR", "CLIMATE"]]);
    expect(selectCandidates(items, { ...request, relaxCategories: ["BOTTOM"] }).missingCategories.map((m) => m.category)).toEqual(["FOOTWEAR"]);
    const dirty = [shirt, own("pants", "chino-marinho", { availability: "DIRTY" })];
    expect(selectCandidates(dirty, { ...request, relaxCategories: ["BOTTOM"] }).missingCategories[0]!.reason).toBe("UNAVAILABLE");
  });
});
