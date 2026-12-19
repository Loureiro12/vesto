import { describe, expect, it } from "vitest";
import {
  QUIZ_IMAGES,
  STYLES,
  computeDna,
  computeStyleGap,
  evolutionPlan,
  nextStep,
  pickExtraImages,
  pickQuizImages,
  styleProfileFromDna,
  type QuizResponse,
  type WardrobeItem,
} from "./index.ts";

const base = { goal: "CONFIDENCE", declaredStyle: "URBAN" } as const;
const answer = (style: string, answer: QuizResponse["answer"]): QuizResponse[] =>
  QUIZ_IMAGES.filter((i) => i.style === style)
    .slice(0, 2)
    .map((i) => ({ imageId: i.id, answer }));

describe("teste visual", () => {
  it("tem 54 imagens, seis por estilo", () => {
    expect(QUIZ_IMAGES).toHaveLength(54);
    for (const style of STYLES) expect(QUIZ_IMAGES.filter((i) => i.style === style)).toHaveLength(6);
    expect(new Set(QUIZ_IMAGES.map((i) => i.id)).size).toBe(54);
  });

  it("sorteia 18 imagens balanceadas e reproduzíveis", () => {
    const picked = pickQuizImages(42);
    expect(picked).toHaveLength(18);
    for (const style of STYLES) expect(picked.filter((i) => i.style === style)).toHaveLength(2);
    expect(pickQuizImages(42).map((i) => i.id)).toEqual(picked.map((i) => i.id));
    expect(pickQuizImages(7).map((i) => i.id)).not.toEqual(picked.map((i) => i.id));
  });

  it("só pede imagens extras quando a evidência é insuficiente", () => {
    const clear = [...answer("SMART_CASUAL", "WANT"), ...answer("STREETWEAR", "WEAR")];
    expect(pickExtraImages(clear, 1)).toEqual([]);

    const nothing = answer("SMART_CASUAL", "NICE");
    const extras = pickExtraImages(nothing, 1);
    expect(extras).toHaveLength(6);
    expect(extras.every((i) => !nothing.some((r) => r.imageId === i.id))).toBe(true);

    const tie = [...answer("SMART_CASUAL", "WANT"), ...answer("MINIMALIST", "WANT")];
    expect(pickExtraImages(tie, 1).length).toBeGreaterThan(0);
  });
});

describe("DNA de estilo", () => {
  it("separa o que a pessoa veste do que ela quer vestir", () => {
    const dna = computeDna({
      ...base,
      quiz: [...answer("STREETWEAR", "WEAR"), ...answer("SMART_CASUAL", "WANT"), ...answer("CLASSIC_FORMAL", "NOT_ME")],
    });
    expect(dna.conclusive).toBe(true);
    expect(dna.primaryCurrent).toBe("STREETWEAR");
    expect(dna.primaryDesired).toBe("SMART_CASUAL");
    // Teste 100% + objetivo: afinidade máxima. Rejeição nunca fica negativa.
    expect(dna.desired.SMART_CASUAL).toBe(1);
    expect(dna.current.STREETWEAR).toBe(1);
    expect(dna.desired.CLASSIC_FORMAL).toBe(0);
    // "Já me visto assim" também conta para o desejado, com peso menor.
    expect(dna.desired.STREETWEAR).toBeCloseTo(0.58, 2);
  });

  it("usa o estilo declarado quando o teste não diz nada sobre o presente", () => {
    const dna = computeDna({ goal: "COMFORT", declaredStyle: "FORMAL", quiz: answer("MINIMALIST", "WANT") });
    expect(dna.primaryCurrent).toBe("CLASSIC_FORMAL");
    expect(dna.current.CLASSIC_FORMAL).toBeCloseTo(0.22, 2);
    expect(dna.desired.CASUAL).toBeCloseTo(0.13, 2);
  });

  it("marca como inconclusivo sem resposta positiva", () => {
    const dna = computeDna({ ...base, quiz: answer("SMART_CASUAL", "UNSURE") });
    expect(dna.conclusive).toBe(false);
    expect(dna.primaryDesired).toBeNull();
    expect(dna.primaryCurrent).toBe("STREETWEAR");
  });

  it("vira o perfil do motor de looks, com o padrão quando falta", () => {
    const fallback = { current: ["CASUAL" as const], desired: ["SMART_CASUAL" as const] };
    expect(styleProfileFromDna(null, fallback)).toEqual(fallback);
    const dna = computeDna({ ...base, quiz: [...answer("OLD_MONEY", "WANT"), ...answer("MINIMALIST", "WANT")] });
    const profile = styleProfileFromDna(dna, fallback);
    expect(profile.current).toEqual(["STREETWEAR"]);
    expect(profile.desired.sort()).toEqual(["MINIMALIST", "OLD_MONEY"]);
  });
});

describe("Style Gap", () => {
  let n = 0;
  const item = (category: WardrobeItem["category"], subcategory: WardrobeItem["subcategory"], affinities: WardrobeItem["styleAffinities"], availability: WardrobeItem["availability"] = "AVAILABLE"): WardrobeItem => ({
    id: `item-${(n += 1)}`,
    name: "Peça",
    category,
    subcategory,
    colorPrimary: { name: "Branco", family: "WHITE", hex: "#FFFFFF" },
    colorsSecondary: [],
    pattern: "SOLID",
    formalityMin: 2,
    formalityMax: 3,
    climates: ["MILD"],
    material: "COTTON",
    materialInferred: false,
    fit: "REGULAR",
    fitInferred: false,
    layer: "BASE",
    styleAffinities: affinities,
    availability,
  });

  it("não pontua sem peças ou sem estilo desejado", () => {
    expect(computeStyleGap([], { SMART_CASUAL: 1 })).toMatchObject({ alignment: null, band: null, preliminary: true });
    expect(computeStyleGap([item("TOP", "POLO", { CASUAL: 1 })], null).alignment).toBeNull();
  });

  it("mede o melhor encaixe de cada peça nos estilos desejados", () => {
    const items = [
      item("TOP", "POLO", { SMART_CASUAL: 1, CASUAL: 0.4 }),
      item("TOP", "T_SHIRT", { STREETWEAR: 0.9, SMART_CASUAL: 0.2 }),
      item("BOTTOM", "CHINO", { MINIMALIST: 0.8, SMART_CASUAL: 0.5 }),
      item("FOOTWEAR", "LOAFER", { SMART_CASUAL: 0.9 }, "DIRTY"),
    ];
    // Desejado: casual elegante 1,0 e minimalista 0,8 (peso relativo 0,8).
    const gap = computeStyleGap(items, { SMART_CASUAL: 1, MINIMALIST: 0.8, STREETWEAR: 0.1 });
    // max(1; -) = 1 | 0,2 | max(0,5; 0,8 x 0,8 = 0,64) = 0,64 | 0,9  ->  média 0,685
    expect(gap.alignment).toBe(69);
    expect(gap.band).toBe("OPPORTUNITIES");
    expect(gap.targetStyle).toBe("SMART_CASUAL");
    expect(gap.preliminary).toBe(true);
    expect(gap.inventory[0]).toEqual({ style: "SMART_CASUAL", share: 50 });
    // Peça suja conta no alinhamento, mas não na cobertura para montar looks.
    expect(gap.coverage.find((c) => c.category === "FOOTWEAR")).toEqual({ category: "FOOTWEAR", count: 0, good: false });
    expect(gap.coverage.find((c) => c.category === "TOP")).toMatchObject({ count: 2, good: false });
  });

  it("escolhe o próximo passo sem sugerir compra", () => {
    const desired = { SMART_CASUAL: 1 };
    const few = [item("TOP", "POLO", { SMART_CASUAL: 1 })];
    expect(nextStep(few, desired, new Set())).toEqual({ kind: "ADD_ITEMS", missing: 7 });

    const eight = [
      item("TOP", "POLO", { SMART_CASUAL: 0.9 }),
      item("TOP", "T_SHIRT", { SMART_CASUAL: 0.2 }),
      item("BOTTOM", "CHINO", { SMART_CASUAL: 1 }),
      item("BOTTOM", "JEANS", { SMART_CASUAL: 0.6 }, "DIRTY"),
      ...Array.from({ length: 4 }, () => item("TOP", "T_SHIRT", { CASUAL: 1 })),
    ];
    expect(nextStep(eight, null, new Set())).toEqual({ kind: "DEFINE_GOAL" });
    // A mais alinhada e disponível que ainda não foi usada.
    expect(nextStep(eight, desired, new Set())).toMatchObject({ kind: "WEAR_ITEM", itemId: eight[2]!.id });
    expect(nextStep(eight, desired, new Set([eight[2]!.id]))).toMatchObject({ kind: "WEAR_ITEM", itemId: eight[0]!.id });
    // Peça suja não é sugerida; sem alinhadas inéditas, o passo é o modo Ideal.
    expect(nextStep(eight, desired, new Set([eight[0]!.id, eight[2]!.id]))).toEqual({ kind: "GO_IDEAL" });
  });

  it("monta o plano de evolução com o ganho de cada ação", () => {
    const desired = { SMART_CASUAL: 1 };
    const items = [
      item("TOP", "POLO", { SMART_CASUAL: 1 }),
      item("TOP", "POLO", { SMART_CASUAL: 0.8 }),
      item("TOP", "T_SHIRT", { SMART_CASUAL: 0.1 }),
      item("TOP", "T_SHIRT", { SMART_CASUAL: 0.2 }),
      item("TOP", "T_SHIRT", { SMART_CASUAL: 0.6 }),
      item("BOTTOM", "CHINO", { SMART_CASUAL: 0.9 }),
      item("BOTTOM", "JEANS", { SMART_CASUAL: 0.2 }),
      item("FOOTWEAR", "LOAFER", { SMART_CASUAL: 0.6 }),
    ];
    // Soma 4,4 em 8 peças: 55 pontos.
    const now = new Date("2026-12-19T12:00:00Z");
    const worn = [
      { wornAt: "2026-12-10T12:00:00Z", itemIds: [items[0]!.id, items[6]!.id] },
      { wornAt: "2026-10-01T12:00:00Z", itemIds: [items[5]!.id] },
    ];
    const wishes = [
      { id: "w1", name: "Blazer", attributes: { styleAffinities: { SMART_CASUAL: 1 } } },
      { id: "w2", name: "Moletom", attributes: { styleAffinities: { SMART_CASUAL: 0.1 } } },
    ];
    const plan = evolutionPlan(items, desired, worn, wishes, now);
    expect(plan.toAligned).toBe(20);
    // Só o look dos últimos 30 dias: (1 + 0,2) / 2.
    expect(plan).toMatchObject({ practice: 60, practiceLooks: 1 });
    expect(plan.actions).toEqual([
      // A mais alinhada que nunca foi usada (a polo de 1,0 e a chino já foram).
      { kind: "WEAR_ITEM", itemId: items[1]!.id, name: "Peça" },
      { kind: "BUY_WISH", wishId: "w1", name: "Blazer", gain: 5, result: 60 },
      // Parte de baixo, calçado e casaco estão limitados; casaco não tem peça alguma.
      { kind: "MISSING_PIECE", category: "OUTERWEAR", gain: 4, result: 59 },
      // Só uma camiseta: tirar a segunda deixaria a parte de cima abaixo do mínimo,
      // e o jeans fica porque a parte de baixo já está limitada.
      { kind: "ARCHIVE_ITEMS", items: [{ id: items[2]!.id, name: "Peça" }], gain: 6, result: 61 },
    ]);

    expect(evolutionPlan(items, null, worn, wishes, now)).toEqual({ practice: null, practiceLooks: 0, toAligned: null, actions: [] });
    expect(evolutionPlan(items, desired, [], [], now).practice).toBeNull();
  });

  it("ignora peças arquivadas", () => {
    const gap = computeStyleGap([item("TOP", "POLO", { SMART_CASUAL: 1 }, "ARCHIVED")], { SMART_CASUAL: 1 });
    expect(gap).toMatchObject({ alignment: null, itemCount: 0 });
  });
});
