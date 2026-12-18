import { describe, expect, it } from "vitest";
import {
  blendWithReferences,
  computeWishFit,
  normalizeProductUrl,
  pairsWith,
  wishCandidates,
  summarizeReferences,
  GenerateLooksRequestSchema,
  ItemAttributesSchema,
  RequiredItemError,
  categoryOf,
  climateFromTemperature,
  formalityRange,
  greetingName,
  normalizeName,
  occasionTitle,
  periodFromHour,
  selectCandidates,
  validateOutfit,
  type Outfit,
  type WardrobeItem,
} from "./index.ts";

let n = 0;
function item(over: Partial<WardrobeItem> & Pick<WardrobeItem, "category" | "subcategory">): WardrobeItem {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    name: `Peça ${n}`,
    colorPrimary: { name: "Branco", family: "WHITE", hex: "#FFFFFF" },
    colorsSecondary: [],
    pattern: "SOLID",
    formalityMin: 2,
    formalityMax: 3,
    climates: ["HOT", "MILD"],
    material: "COTTON",
    materialInferred: false,
    fit: "REGULAR",
    fitInferred: false,
    layer: "BASE",
    styleAffinities: {},
    availability: "AVAILABLE",
    ...over,
  };
}

const request = (over: object = {}) =>
  GenerateLooksRequestSchema.parse({ occasion: "RESTAURANT", climate: "MILD", period: "NIGHT", ...over });

describe("taxonomia", () => {
  it("deriva a categoria da subcategoria", () => {
    expect(categoryOf("LOAFER")).toBe("FOOTWEAR");
    expect(categoryOf("LINEN_SHIRT")).toBe("TOP");
  });

  it("recusa subcategoria de outra categoria", () => {
    const { id: _id, availability: _a, ...attrs } = item({ category: "TOP", subcategory: "LOAFER" });
    expect(ItemAttributesSchema.safeParse(attrs).success).toBe(false);
  });
});

describe("selectCandidates", () => {
  const shirt = item({ category: "TOP", subcategory: "LINEN_SHIRT" });
  const chino = item({ category: "BOTTOM", subcategory: "CHINO" });
  const loafer = item({ category: "FOOTWEAR", subcategory: "LOAFER", formalityMin: 3, formalityMax: 4 });
  const sneaker = item({ category: "FOOTWEAR", subcategory: "CASUAL_SNEAKER", formalityMin: 1, formalityMax: 2 });

  it("mantém peças disponíveis que cabem na ocasião e no clima", () => {
    const sel = selectCandidates([shirt, chino, loafer, sneaker], request());
    expect(sel.candidates).toHaveLength(4);
    expect(sel.missingCategories).toEqual([]);
  });

  it("reproduz a tela 23: loafer sujo e tênis casual demais para casamento", () => {
    const formalShirt = item({ category: "TOP", subcategory: "DRESS_SHIRT", formalityMin: 3, formalityMax: 5 });
    const trousers = item({ category: "BOTTOM", subcategory: "TAILORED_TROUSERS", formalityMin: 3, formalityMax: 5 });
    const dirtyLoafer = { ...loafer, availability: "DIRTY" as const };
    const sel = selectCandidates([formalShirt, trousers, dirtyLoafer, sneaker], request({ occasion: "WEDDING" }));
    expect(sel.missingCategories.map((m) => m.category)).toEqual(["FOOTWEAR"]);
    expect(sel.missingCategories[0]).toMatchObject({ owned: 2, reason: "UNAVAILABLE" });
    expect(sel.slotOptions).toEqual([
      { category: "TOP", options: 1 },
      { category: "BOTTOM", options: 1 },
      { category: "FOOTWEAR", options: 0 },
    ]);
  });

  it("aponta categoria sem nenhuma peça cadastrada", () => {
    const sel = selectCandidates([shirt, chino], request());
    expect(sel.missingCategories[0]).toMatchObject({ category: "FOOTWEAR", reason: "NONE_OWNED", owned: 0 });
  });

  it("filtra por clima, menos acessórios", () => {
    const wool = item({ category: "TOP", subcategory: "SWEATER", climates: ["COLD"] });
    const watch = item({ category: "ACCESSORY", subcategory: "WATCH", climates: ["COLD"] });
    const sel = selectCandidates([wool, watch, chino, loafer], request({ climate: "HOT" }));
    expect(sel.candidates.map((c) => c.id)).toContain(watch.id);
    expect(sel.missingCategories[0]).toMatchObject({ category: "TOP", reason: "CLIMATE" });
  });

  it("inclui a peça obrigatória mesmo fora da faixa da ocasião", () => {
    const sel = selectCandidates(
      [shirt, chino, loafer, sneaker],
      request({ occasion: "WEDDING", requiredItemId: sneaker.id }),
    );
    expect(sel.candidates.map((c) => c.id)).toContain(sneaker.id);
  });

  it("o tipo de look alarga a faixa da ocasião em um nível", () => {
    const ids = (over: object) => selectCandidates([shirt, chino, loafer, sneaker], request(over)).candidates.map((c) => c.id);
    expect(ids({ occasion: "MEETING" })).not.toContain(sneaker.id);
    expect(ids({ occasion: "MEETING", style: "STREETWEAR" })).toContain(sneaker.id);
    expect(formalityRange({ occasion: "EVERYDAY", style: "STREETWEAR" })).toEqual([1, 3]);
    expect(formalityRange({ occasion: "WEDDING", style: "CLASSIC_FORMAL" })).toEqual([4, 5]);
  });

  it("mostra a ocasião escrita pelo usuário, encurtada", () => {
    expect(occasionTitle(request({ occasion: "OTHER" }))).toBe("Outra");
    expect(occasionTitle(request({ occasion: "OTHER", occasionText: " Igreja " }))).toBe("Igreja");
    const long = occasionTitle(request({ occasion: "OTHER", occasionText: "vou para a igreja, mas quero um look mais street" }));
    expect(long.length).toBeLessThanOrEqual(28);
    expect(long.endsWith("…")).toBe(true);
    expect(GenerateLooksRequestSchema.safeParse({ ...request(), occasionText: "a".repeat(161) }).success).toBe(false);
  });

  it("recusa peça obrigatória indisponível ou inexistente", () => {
    const dirty = { ...shirt, availability: "DIRTY" as const };
    expect(() => selectCandidates([dirty], request({ requiredItemId: dirty.id }))).toThrow(RequiredItemError);
    expect(() =>
      selectCandidates([shirt], request({ requiredItemId: "11111111-1111-4111-8111-111111111111" })),
    ).toThrow(RequiredItemError);
  });
});

describe("validateOutfit", () => {
  const shirt = item({ category: "TOP", subcategory: "LINEN_SHIRT" });
  const polo = item({ category: "TOP", subcategory: "POLO" });
  const chino = item({ category: "BOTTOM", subcategory: "CHINO" });
  const loafer = item({ category: "FOOTWEAR", subcategory: "LOAFER" });
  const watch = item({ category: "ACCESSORY", subcategory: "WATCH" });
  const watch2 = item({ category: "ACCESSORY", subcategory: "WATCH" });
  const byId = new Map([shirt, polo, chino, loafer, watch, watch2].map((i) => [i.id, i]));

  const outfit = (items: Outfit["items"]): Outfit => ({
    type: "SAFE",
    name: "Linho e loafer",
    items,
    explanation: "x",
    stylingTips: [],
  });
  const base: Outfit["items"] = [
    { itemId: shirt.id, slot: "TOP" },
    { itemId: chino.id, slot: "BOTTOM" },
    { itemId: loafer.id, slot: "FOOTWEAR" },
  ];
  const codes = (o: Outfit, required?: string) => validateOutfit(o, byId, required).map((i) => i.code);

  it("aceita a composição mínima", () => {
    expect(codes(outfit(base))).toEqual([]);
  });

  it("recusa peça inventada", () => {
    const bad = [...base.slice(0, 2), { itemId: "inventada", slot: "FOOTWEAR" as const }];
    expect(codes(outfit(bad))).toEqual(["UNKNOWN_ITEM", "SLOT_COUNT"]);
  });

  it("recusa dois TOPs, slot trocado e duplicata", () => {
    expect(codes(outfit([...base, { itemId: polo.id, slot: "TOP" }]))).toContain("SLOT_COUNT");
    expect(codes(outfit([{ itemId: shirt.id, slot: "BOTTOM" }, ...base.slice(1)]))).toContain("SLOT_MISMATCH");
    expect(codes(outfit([...base, base[0]!]))).toContain("DUPLICATE_ITEM");
  });

  it("recusa acessórios da mesma subcategoria", () => {
    const o = outfit([...base, { itemId: watch.id, slot: "ACCESSORY" }, { itemId: watch2.id, slot: "ACCESSORY" }]);
    expect(codes(o)).toEqual(["ACCESSORY_SUBCATEGORY"]);
  });

  it("exige a peça obrigatória", () => {
    expect(codes(outfit(base), polo.id)).toEqual(["REQUIRED_ITEM_MISSING"]);
    expect(codes(outfit(base), shirt.id)).toEqual([]);
  });
});

describe("nome e clima", () => {
  it("limpa o nome e usa só o primeiro na saudação", () => {
    expect(normalizeName("  Andre   Loureiro ")).toBe("Andre Loureiro");
    expect(normalizeName("   ")).toBeNull();
    expect(normalizeName(null)).toBeNull();
    expect(normalizeName("x".repeat(60))).toHaveLength(40);
    expect(greetingName("Andre Loureiro")).toBe("Andre");
    expect(greetingName("Maximilianoaugusto Silva")).toBe("Maximilianoaugu…");
    expect(greetingName("")).toBeNull();
  });

  it("converte a temperatura na faixa de clima", () => {
    expect(climateFromTemperature(8)).toBe("COLD");
    expect(climateFromTemperature(15.9)).toBe("COLD");
    expect(climateFromTemperature(16)).toBe("MILD");
    expect(climateFromTemperature(24)).toBe("MILD");
    expect(climateFromTemperature(26)).toBe("HOT");
    expect(climateFromTemperature(34)).toBe("HOT");
  });

  it("converte a hora no período do dia", () => {
    expect([0, 4, 5, 11].map(periodFromHour)).toEqual(["NIGHT", "NIGHT", "MORNING", "MORNING"]);
    expect([12, 17, 18, 23].map(periodFromHour)).toEqual(["AFTERNOON", "AFTERNOON", "NIGHT", "NIGHT"]);
  });
});

describe("referências de estilo no pedido de look", () => {
  const reference = (intent: "CURRENT" | "DESIRED", traits: string[], affinities: Record<string, number>, liked: string[] = []) => ({
    intent,
    traits,
    style_affinities: affinities,
    liked,
  });

  it("separa desejado de atual, conta o que se repete e junta o que ele gosta", () => {
    const summary = summarizeReferences([
      reference("DESIRED", ["Tons neutros", "Calça de alfaiataria"], { OLD_MONEY: 0.9 }, ["COLORS", "COMBINATION"]),
      reference("DESIRED", ["tons neutros", "Mocassim"], { OLD_MONEY: 0.7, MINIMALIST: 0.6 }, ["COLORS"]),
      reference("CURRENT", ["Jeans escuro"], { CASUAL: 0.8 }, ["INVALIDO"]),
    ]);
    expect(summary.total).toBe(3);
    expect(summary.groups.map((g) => g.intent)).toEqual(["DESIRED", "CURRENT"]);
    expect(summary.groups[0]).toMatchObject({ count: 2, styles: ["OLD_MONEY"] });
    expect(summary.groups[0]!.traits[0]).toBe("Tons neutros (em 2 de 2)");
    expect(summary.groups[1]!.traits).toEqual(["Jeans escuro"]);
    expect(summary.liked).toEqual(["as cores (2)", "a combinação (1)"]);
  });

  it("sem referências devolve o resumo vazio", () => {
    expect(summarizeReferences([])).toEqual({ total: 0, groups: [], liked: [] });
  });

  it("cada referência puxa 10% do DNA, até 40%", () => {
    const base = { CASUAL: 1 };
    expect(blendWithReferences(base, [])).toBe(base);
    const one = blendWithReferences(base, [{ style_affinities: { OLD_MONEY: 1 } }]);
    expect(one).toEqual({ CASUAL: 0.9, OLD_MONEY: 0.1 });
    const many = blendWithReferences(base, Array.from({ length: 9 }, () => ({ style_affinities: { OLD_MONEY: 1 } })));
    expect(many).toEqual({ CASUAL: 0.6, OLD_MONEY: 0.4 });
  });
});

describe("lista de desejos", () => {
  const navy = { name: "Azul-marinho", family: "NAVY", hex: "#1F2A44" } as const;
  const red = { name: "Vermelho", family: "RED", hex: "#B93A3A" } as const;
  const green = { name: "Verde", family: "GREEN", hex: "#5B6341" } as const;
  const context = { current: { CASUAL: 0.8 }, desired: { SMART_CASUAL: 1 }, avoidedColors: [] as string[] };
  const { id: _id, availability: _a, ...wish } = item({
    category: "TOP",
    subcategory: "LINEN_SHIRT",
    colorPrimary: navy,
    styleAffinities: { SMART_CASUAL: 0.8, CASUAL: 0.4 },
  });

  it("pairsWith exige ocasião e clima em comum e evita cores e estampas brigando", () => {
    const chino = item({ category: "BOTTOM", subcategory: "CHINO" });
    expect(pairsWith(wish, chino)).toBe(true);
    expect(pairsWith(wish, item({ category: "TOP", subcategory: "POLO" }))).toBe(false);
    expect(pairsWith(wish, item({ category: "BOTTOM", subcategory: "TAILORED_TROUSERS", formalityMin: 4, formalityMax: 5 }))).toBe(false);
    expect(pairsWith(wish, item({ category: "BOTTOM", subcategory: "JEANS", climates: ["COLD"] }))).toBe(false);
    expect(pairsWith({ ...wish, colorPrimary: red }, item({ category: "BOTTOM", subcategory: "CHINO", colorPrimary: green }))).toBe(false);
    expect(pairsWith({ ...wish, pattern: "STRIPED" }, item({ category: "BOTTOM", subcategory: "CHINO", pattern: "PLAID" }))).toBe(false);
  });

  it("conta pares, looks novos, peças parecidas e lacunas", () => {
    const items = [
      item({ category: "BOTTOM", subcategory: "CHINO" }),
      item({ category: "BOTTOM", subcategory: "JEANS", climates: ["COLD"] }),
      item({ category: "FOOTWEAR", subcategory: "LOAFER" }),
      item({ category: "FOOTWEAR", subcategory: "CASUAL_SNEAKER" }),
      item({ category: "TOP", subcategory: "LINEN_SHIRT", colorPrimary: navy, name: "Camisa marinho" }),
      item({ category: "BOTTOM", subcategory: "CHINO", availability: "LAUNDRY" }),
    ];
    const fit = computeWishFit(wish, items, context);
    expect(fit.pairCount).toBe(3);
    expect(fit.pairTotal).toBe(4);
    expect(fit.outfitCount).toBe(2);
    expect(fit.similar.map((s) => s.name)).toEqual(["Camisa marinho"]);
    expect(fit.fillsGap).toBe(true);
    expect(fit.styleFit).toBe(80);
    expect(fit.wardrobeCount).toBe(6);
    expect(wishCandidates(wish, items)).toHaveLength(3);
  });

  it("cor evitada derruba a nota, e sem DNA o encaixe fica sem dado", () => {
    const items = [item({ category: "BOTTOM", subcategory: "CHINO" }), item({ category: "FOOTWEAR", subcategory: "LOAFER" })];
    const plain = computeWishFit(wish, items, context);
    const avoided = computeWishFit(wish, items, { ...context, avoidedColors: ["NAVY"] });
    expect(avoided.avoidedColor).toBe(true);
    expect(avoided.score).toBe(plain.score - 20);
    expect(computeWishFit(wish, [], { current: null, desired: null, avoidedColors: [] })).toMatchObject({ styleFit: null, score: 58, outfitCount: 0 });
  });

  it("normalizeProductUrl só aceita endereço público http(s)", () => {
    expect(normalizeProductUrl("loja.com.br/p/1")).toBe("https://loja.com.br/p/1");
    expect(normalizeProductUrl(" https://www.loja.com.br/p?x=1 ")).toBe("https://www.loja.com.br/p?x=1");
    for (const bad of ["", "ftp://loja.com.br", "http://localhost:3000", "http://192.168.0.1/x", "http://[::1]/", "https://user:pw@loja.com.br", "https://servidor.internal/x", "javascript:alert(1)"]) {
      expect(normalizeProductUrl(bad), bad).toBeNull();
    }
  });
});
