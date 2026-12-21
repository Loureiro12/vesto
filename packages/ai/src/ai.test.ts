import { describe, expect, it } from "vitest";
import { GenerateLooksRequestSchema, computeStyleGap, type WardrobeItem } from "@vesto/domain";
import {
  estimateCostUsd,
  AiError,
  FakeProvider,
  buildLooks,
  buildLooksUserMessage,
  classifyItem,
  createProvider,
  normalizeClassification,
  FakeImageProvider,
  PREPARE_GARMENT_PROMPT,
  buildTryOnPrompt,
  createImageProvider,
  toPhotoCheck,
  assessWish,
  buildWishVerdictMessage,
  pickStoreOffers,
  readWish,
  reviewWardrobe,
  buildWardrobeAnalysisMessage,
  type AiLooks,
  type AiProvider,
  type ProposeLooksInput,
} from "./index.ts";

const fake = new FakeProvider();
const computeGap = (items: WardrobeItem[]) => computeStyleGap(items, { SMART_CASUAL: 0.9 }).alignment;
const image = { imageBase64: "", mediaType: "image/jpeg" as const };

async function wardrobe(filenames: string[]): Promise<WardrobeItem[]> {
  const items: WardrobeItem[] = [];
  for (const [index, filename] of filenames.entries()) {
    const { result } = await classifyItem(fake, { ...image, filename });
    if (!result.usable) throw new Error(`fixture inválida: ${filename}`);
    items.push({
      ...result.attributes,
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      availability: "AVAILABLE",
    });
  }
  return items;
}

const request = (over: object = {}) =>
  GenerateLooksRequestSchema.parse({ occasion: "RESTAURANT", climate: "MILD", period: "NIGHT", ...over });

/** Provedor que devolve respostas roteirizadas, uma por chamada. */
function scripted(responses: AiLooks[]): AiProvider & { calls: ProposeLooksInput[] } {
  const calls: ProposeLooksInput[] = [];
  return {
    name: "fake",
    calls,
    classifyItem: fake.classifyItem.bind(fake),
    checkPersonPhoto: fake.checkPersonPhoto.bind(fake),
    analyzeReference: fake.analyzeReference.bind(fake),
    describeWish: fake.describeWish.bind(fake),
    assessWish: fake.assessWish.bind(fake),
    analyzeWardrobe: fake.analyzeWardrobe.bind(fake),
    findStores: fake.findStores.bind(fake),
    async proposeLooks(input) {
      calls.push(input);
      const output = responses[calls.length - 1];
      if (!output) throw new Error("sem resposta roteirizada");
      return { output, model: "scripted", usage: { inputTokens: 10, outputTokens: 5 } };
    },
  };
}

const look = (type: AiLooks["outfits"][number]["type"], refs: [string, string, string]): AiLooks["outfits"][number] => ({
  type,
  name: `Look ${type}`,
  items: [
    { ref: refs[0], slot: "TOP" },
    { ref: refs[1], slot: "BOTTOM" },
    { ref: refs[2], slot: "FOOTWEAR" },
  ],
  explanation: "Funciona.",
  stylingTips: ["Dobre as mangas."],
});

describe("normalizeClassification", () => {
  it("deriva a categoria e marca UNKNOWN como inferido", async () => {
    const { output } = await fake.classifyItem({ ...image, filename: "loafer.jpg" });
    const result = normalizeClassification({ ...output, material: "UNKNOWN", materialInferred: false });
    expect(result).toMatchObject({
      usable: true,
      attributes: { category: "FOOTWEAR", subcategory: "LOAFER", materialInferred: true },
    });
  });

  it("corrige faixas e cores fora do contrato", async () => {
    const { output } = await fake.classifyItem({ ...image, filename: "chino.jpg" });
    const result = normalizeClassification({
      ...output,
      formalityMin: 9,
      formalityMax: 0,
      climates: [],
      colorPrimary: { name: "Bege", family: "BEIGE", hex: "bege" },
      styleAffinities: { ...output.styleAffinities, CASUAL: 3 },
    });
    if (!result.usable) throw new Error("deveria ser utilizável");
    expect(result.attributes).toMatchObject({
      formalityMin: 1,
      formalityMax: 5,
      climates: ["HOT", "MILD", "COLD"],
      colorPrimary: { hex: "#808080" },
    });
    expect(result.attributes.styleAffinities.CASUAL).toBe(1);
  });

  it("devolve o motivo quando a foto não serve", async () => {
    const { result } = await classifyItem(fake, { ...image, filename: "varias-pecas.jpg" });
    expect(result).toMatchObject({ usable: false, reason: "MULTIPLE_ITEMS" });
  });
});

describe("buildLooks", () => {
  it("monta looks válidos com o provedor fake", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "polo.jpg", "chino.jpg", "jeans.jpg", "loafer.jpg", "tenis.jpg"]);
    const result = await buildLooks(fake, request(), items);
    expect(result.outfits.length).toBeGreaterThanOrEqual(2);
    expect(result.attempts).toBe(1);
    const ids = new Set(items.map((i) => i.id));
    for (const outfit of result.outfits) {
      expect(outfit.items.every((i) => ids.has(i.itemId))).toBe(true);
    }
  });

  it("descarta look com peça inventada e mantém os válidos", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "chino.jpg", "loafer.jpg"]);
    const provider = scripted([
      { outfits: [look("SAFE", ["p1", "p2", "p3"]), look("ELEGANT", ["p1", "p2", "p99"])], limitations: [" Falta um casaco. "] },
    ]);
    const result = await buildLooks(provider, request(), items);
    expect(result.outfits.map((o) => o.type)).toEqual(["SAFE"]);
    expect(result.limitations).toEqual(["Falta um casaco."]);
    expect(result.outfits[0]!.items[0]!.itemId).toBe(items[0]!.id);
  });

  it("descarta alternativa que repete as mesmas peças", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "chino.jpg", "loafer.jpg"]);
    const provider = scripted([
      { outfits: [look("SAFE", ["p1", "p2", "p3"]), look("CREATIVE", ["p1", "p2", "p3"])], limitations: [] },
    ]);
    expect((await buildLooks(provider, request(), items)).outfits).toHaveLength(1);
  });

  it("tenta de novo com os motivos quando nada é válido", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "chino.jpg", "loafer.jpg"]);
    const provider = scripted([
      { outfits: [look("SAFE", ["p1", "p1", "p3"])], limitations: [] },
      { outfits: [look("SAFE", ["p1", "p2", "p3"])], limitations: [] },
    ]);
    const result = await buildLooks(provider, request(), items);
    expect(result.attempts).toBe(2);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 10 });
    expect(provider.calls[1]!.feedback?.join(" ")).toContain("p1");
    expect(buildLooksUserMessage(provider.calls[1]!)).toContain("tentativa anterior");
  });

  it("falha com NO_VALID_OUTFIT depois da segunda tentativa", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "chino.jpg", "loafer.jpg"]);
    const provider = scripted([
      { outfits: [], limitations: [] },
      { outfits: [look("SAFE", ["p1", "p2", "x"])], limitations: [] },
    ]);
    await expect(buildLooks(provider, request(), items)).rejects.toMatchObject({ code: "NO_VALID_OUTFIT" });
  });

  it("exige a peça obrigatória em todos os looks", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "polo.jpg", "chino.jpg", "loafer.jpg"]);
    const provider = scripted([
      { outfits: [look("SAFE", ["p1", "p3", "p4"]), look("ELEGANT", ["p2", "p3", "p4"])], limitations: [] },
    ]);
    const result = await buildLooks(provider, request({ requiredItemId: items[1]!.id }), items);
    expect(result.outfits.map((o) => o.type)).toEqual(["ELEGANT"]);
    expect(provider.calls[0]!.requiredRef).toBe("p2");
  });
});

describe("prompt de looks", () => {
  it("lista as peças por ref e isola a observação do usuário", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "chino.jpg"]);
    const text = buildLooksUserMessage({
      request: request({ note: "vou andar bastante" }),
      candidates: items.map((item, i) => ({ ...item, ref: `p${i + 1}` })),
    });
    expect(text).toContain('- p1 | TOP | Camisa de linho | "Camisa de linho"');
    expect(text).toContain("<observacao_do_usuario>\nvou andar bastante\n</observacao_do_usuario>");
    expect(text).not.toContain(items[0]!.id);
  });
});

describe("tipo de look e ocasião escrita no prompt", () => {
  it("o tipo pedido entra no lugar do modo e o texto da ocasião vai isolado", () => {
    const occasionText = "vou para a igreja, mas quero um look mais street";
    const text = buildLooksUserMessage({ request: request({ occasion: "OTHER", occasionText, style: "STREETWEAR" }), candidates: [] });
    expect(text).toContain("- Tipo de look pedido: STREETWEAR (Streetwear)");
    expect(text).not.toContain("- Modo:");
    expect(text).toContain(`<ocasiao_do_usuario>\n${occasionText}\n</ocasiao_do_usuario>`);
  });

  it("sem tipo pedido, vale o modo", () => {
    const text = buildLooksUserMessage({ request: request(), candidates: [] });
    expect(text).toContain("- Modo: TRANSITION");
    expect(text).not.toContain("Tipo de look pedido");
    expect(text).not.toContain("ocasiao_do_usuario");
  });
});

describe("preferências no prompt de looks", () => {
  it("leva cores evitadas, restrições, referências e descartes", async () => {
    const items = await wardrobe(["camisa-linho.jpg", "chino.jpg"]);
    const text = buildLooksUserMessage({
      request: request(),
      candidates: items.map((item, i) => ({ ...item, ref: `p${i + 1}` })),
      context: {
        avoidedColors: ["Preto", "Rosa"],
        restrictions: ["Não uso sapato social"],
        dressCode: null,
        references: {
          total: 3,
          groups: [
            { intent: "DESIRED", count: 2, traits: ["Tons neutros (em 2 de 2)", "Calça de alfaiataria"], styles: ["OLD_MONEY"] },
            { intent: "CURRENT", count: 1, traits: ["Jeans escuro"], styles: [] },
          ],
          liked: ["as cores (2)", "a combinação (1)"],
        },
        dismissalFeedback: ["Formal demais em looks para Restaurante (2 vezes)"],
      },
    });
    expect(text).toContain("Referências de estilo salvas por ele (3)");
    expect(text).toContain("- Do estilo que ele quer ter (2): Tons neutros (em 2 de 2), Calça de alfaiataria | estilos que reforçam: OLD_MONEY");
    expect(text).toContain("- Do estilo que ele já usa (1): Jeans escuro");
    expect(text).toContain("- O que ele marcou que gosta nelas: as cores (2), a combinação (1)");
    expect(text).toContain("Preferências do usuário");
    expect(text).toContain("- Cores que evita: Preto, Rosa");
    expect(text).toContain("  - Formal demais em looks para Restaurante (2 vezes)");
    expect(text).not.toContain("Dress code");
  });

  it("omite a seção quando não há preferências", async () => {
    const items = await wardrobe(["camisa-linho.jpg"]);
    const text = buildLooksUserMessage({
      request: request(),
      candidates: items.map((item, i) => ({ ...item, ref: `p${i + 1}` })),
      context: { avoidedColors: [], restrictions: [], dressCode: null, references: { total: 0, groups: [], liked: [] }, dismissalFeedback: [] },
    });
    expect(text).not.toContain("Preferências do usuário");
    expect(text).not.toContain("Referências de estilo");
  });
});

describe("createProvider", () => {
  it("não cai no fake quando falta a chave", () => {
    expect(() => createProvider({})).toThrow(AiError);
    expect(createProvider({ AI_PROVIDER: "fake" }).name).toBe("fake");
    expect(createProvider({ ANTHROPIC_API_KEY: "sk-ant-teste" }).name).toBe("anthropic");
  });
});

describe("provador", () => {
  it("aprova a foto só quando as três verificações passam", () => {
    expect(toPhotoCheck({ fullBody: true, lighting: true, singlePerson: true })).toMatchObject({ approved: true, reason: null });
    const cut = toPhotoCheck({ fullBody: false, lighting: true, singlePerson: true });
    expect(cut.approved).toBe(false);
    expect(cut.reason).toContain("corpo inteiro");
    expect(toPhotoCheck({ fullBody: false, lighting: false, singlePerson: false }).reason).toContain("só você");
  });

  it("numera as peças no prompt a partir da imagem 2", () => {
    const prompt = buildTryOnPrompt([
      { base64: "", mediaType: "image/jpeg", slot: "TOP", name: "Camisa de linho" },
      { base64: "", mediaType: "image/jpeg", slot: "FOOTWEAR", name: "Loafer marrom" },
    ]);
    expect(prompt).toContain('- Image 2: the top ("Camisa de linho")');
    expect(prompt).toContain('- Image 3: the shoes ("Loafer marrom")');
  });

  it("a prévia tira a pessoa do cenário da foto e a coloca em estúdio, sem mudar a pessoa", () => {
    const prompt = buildTryOnPrompt([{ base64: "", mediaType: "image/jpeg", slot: "TOP", name: "Polo" }]);
    expect(prompt).toContain("plain photo studio");
    expect(prompt).toContain("Remove the room");
    expect(prompt).not.toContain("Keep the background");
    expect(prompt).toContain("Do not slim, enlarge, retouch or beautify them");
  });

  it("a preparação da foto pede fidelidade à peça e fundo branco", async () => {
    expect(PREPARE_GARMENT_PROMPT).toContain("pure white background");
    expect(PREPARE_GARMENT_PROMPT).toContain("Do not restyle, recolour or idealise");
    const photo = { base64: "abc", mediaType: "image/jpeg" as const };
    expect((await new FakeImageProvider().prepareGarment(photo)).imageBase64).toBe("abc");
  });

  it("não cai no fake quando falta a chave do gerador de imagens", async () => {
    expect(() => createImageProvider({})).toThrow(AiError);
    expect(createImageProvider({ GEMINI_API_KEY: "x" }).name).toBe("gemini");
    const provider = createImageProvider({ IMAGE_PROVIDER: "fake" });
    expect(provider).toBeInstanceOf(FakeImageProvider);
    const person = { base64: "abc", mediaType: "image/jpeg" as const };
    const out = await provider.generateTryOn({ person, garments: [{ ...person, slot: "TOP", name: "Polo" }] });
    expect(out.imageBase64).toBe("abc");
  });
});

describe("lista de desejos", () => {
  const context = { current: { CASUAL: 0.8 }, desired: { SMART_CASUAL: 0.9 }, avoidedColors: [] };
  const base = { context, profile: null, preferences: { avoidedColors: [], restrictions: [] } };

  async function wish(description: string) {
    const reading = await readWish(fake, { description });
    if (!reading.result.usable) throw new Error(`fixture inválida: ${description}`);
    return reading.result.attributes;
  }

  it("lê a peça pela descrição e devolve o texto de busca", async () => {
    const reading = await readWish(fake, { description: "Camisa de linho off-white" });
    expect(reading.result).toMatchObject({ usable: true, attributes: { subcategory: "LINEN_SHIRT", category: "TOP" } });
    expect(reading.searchQuery).toBe("camisa de linho masculina");
    expect((await readWish(fake, { description: "não é roupa" })).result.usable).toBe(false);
  });

  it("monta combinações com a peça desejada e as peças do guarda-roupa", async () => {
    const items = await wardrobe(["polo.jpg", "chino.jpg", "jeans.jpg", "tenis.jpg"]);
    const result = await assessWish(fake, { ...base, wish: await wish("loafer marrom"), items });
    expect(result.fit.pairCount).toBeGreaterThan(0);
    expect(result.analysis.outfits.length).toBeGreaterThan(0);
    for (const outfit of result.analysis.outfits) {
      expect(outfit.items.some((i) => i.itemId === "wish" && i.slot === "FOOTWEAR")).toBe(true);
      expect(outfit.items.filter((i) => i.itemId !== "wish").every((i) => items.some((item) => item.id === i.itemId))).toBe(true);
    }
  });

  it("descarta combinação que cita peça fora da lista ou sem a peça desejada", async () => {
    const items = await wardrobe(["polo.jpg", "chino.jpg", "tenis.jpg"]);
    const provider: AiProvider = {
      ...scripted([]),
      async assessWish() {
        return {
          model: "scripted",
          usage: { inputTokens: 1, outputTokens: 1 },
          output: {
            verdict: "BUY",
            headline: "Boa",
            summary: "Resumo.",
            reasons: ["a"],
            cautions: [],
            outfits: [
              { name: "Inventada", items: [{ ref: "p1", slot: "TOP" }, { ref: "p2", slot: "BOTTOM" }, { ref: "p99", slot: "FOOTWEAR" }], explanation: "x" },
              { name: "Sem o desejo", items: [{ ref: "p1", slot: "TOP" }, { ref: "p2", slot: "BOTTOM" }, { ref: "p3", slot: "FOOTWEAR" }], explanation: "x" },
              { name: "Certa", items: [{ ref: "p1", slot: "TOP" }, { ref: "p2", slot: "BOTTOM" }, { ref: "nova", slot: "FOOTWEAR" }], explanation: "x" },
            ],
          },
        };
      },
    };
    const result = await assessWish(provider, { ...base, wish: await wish("loafer marrom"), items });
    expect(result.analysis.outfits.map((o) => o.name)).toEqual(["Certa"]);
  });

  it("leva as medidas calculadas para o prompt do parecer", async () => {
    const items = await wardrobe(["polo.jpg", "chino.jpg", "tenis.jpg"]);
    const attributes = await wish("loafer marrom");
    const result = await assessWish(fake, { ...base, wish: attributes, items });
    const message = buildWishVerdictMessage({
      wish: attributes,
      fit: result.fit,
      candidates: items.map((item, index) => ({ ...item, ref: `p${index + 1}` })),
      profile: null,
      preferences: { avoidedColors: ["Rosa"], restrictions: [] },
      similarNames: [],
    });
    expect(message).toContain("- nova | FOOTWEAR");
    expect(message).toContain(`combinam com ela: ${result.fit.pairCount} de ${result.fit.pairTotal}`);
    expect(message).toContain("Cores que evita: Rosa");
  });

  it("só aceita ofertas cujo endereço veio da busca", () => {
    const hits = [
      { url: "https://www.loja.com.br/p/camisa-linho/", title: "Camisa de Linho | Loja" },
      { url: "https://outra.com.br/camisa", title: "Camisa" },
    ];
    const text = `Aqui está: {"offers":[
      {"store":"Loja","title":"Camisa de Linho","url":"https://loja.com.br/p/camisa-linho","price":"R$ 199,90"},
      {"store":"Inventada","title":"Não existe","url":"https://inventada.com.br/p/1","price":null},
      {"store":"","title":"","url":"https://outra.com.br/camisa#fotos"}
    ],"note":"Achei parecidas."}`;
    const result = pickStoreOffers(text, hits);
    expect(result.offers).toEqual([
      { store: "Loja", title: "Camisa de Linho", url: "https://www.loja.com.br/p/camisa-linho/", price: "R$ 199,90" },
      { store: "outra.com.br", title: "Camisa", url: "https://outra.com.br/camisa", price: null },
    ]);
    expect(result.note).toBe("Achei parecidas.");
    expect(pickStoreOffers("sem json", hits)).toEqual({ offers: [], note: null });
  });
});

describe("análise do guarda-roupa", () => {
  const context = { current: { CASUAL: 0.8 }, desired: { SMART_CASUAL: 0.9 }, avoidedColors: [] };
  const base = { context, profile: null, preferences: { avoidedColors: [], restrictions: [] }, wishNames: [] };

  it("mede cada sugestão e descarta o que ele já tem", async () => {
    const items = await wardrobe(["camiseta.jpg", "chino.jpg"]);
    const review = await reviewWardrobe(fake, { ...base, items });
    expect(review.itemCount).toBe(2);
    const names = review.analysis.suggestions.map((s) => s.name);
    expect(names).not.toContain("Camiseta preta");
    expect(names).not.toContain("Chino bege");
    expect(review.analysis.suggestions.length).toBeGreaterThan(0);
    for (const suggestion of review.analysis.suggestions) {
      expect(suggestion.pairCount).toBeGreaterThan(0);
      expect(suggestion.result! - suggestion.gain!).toBe(computeGap(items));
    }
  });

  it("não sugere peça de cor que ele evita", async () => {
    const items = await wardrobe(["camiseta.jpg", "chino.jpg"]);
    const all = await reviewWardrobe(fake, { ...base, items });
    const white = await reviewWardrobe(fake, { ...base, items, context: { ...context, avoidedColors: ["WHITE"] } });
    expect(all.analysis.suggestions.some((s) => s.name === "Camisa de linho")).toBe(true);
    expect(white.analysis.suggestions.some((s) => s.name === "Camisa de linho")).toBe(false);
  });

  it("leva as medidas e a lista de desejos para o prompt", async () => {
    const items = await wardrobe(["camiseta.jpg"]);
    const message = buildWardrobeAnalysisMessage({
      items: items.map((item, index) => ({ ...item, ref: `p${index + 1}` })),
      profile: null,
      preferences: { avoidedColors: ["Amarelo"], restrictions: [] },
      alignment: 42,
      coverage: [{ category: "TOP", count: 1, good: false }],
      wishNames: ["Blazer cinza"],
      maxSuggestions: 5,
    });
    expect(message).toContain("42 de 100");
    expect(message).toContain("Parte de cima: 1 disponíveis (pouca opção)");
    expect(message).toContain("Blazer cinza");
    expect(message).toContain("Cores que evita: Amarelo");
    expect(message).toContain('"Camiseta preta"');
  });
});

describe("estimateCostUsd", () => {
  it("soma tokens pelo preço do modelo, imagens e buscas", () => {
    expect(estimateCostUsd({ model: "claude-sonnet-5-5", inputTokens: 10_000, outputTokens: 2_000 })).toBeCloseTo(0.04, 6);
    expect(estimateCostUsd({ model: "claude-haiku-5-5", inputTokens: 3_000, outputTokens: 1_000, images: 1 })).toBeCloseTo(0.0408, 6);
    expect(estimateCostUsd({ model: "claude-sonnet-5-5", inputTokens: 0, outputTokens: 0, webSearches: 3 })).toBeCloseTo(0.03, 6);
  });

  it("aceita o preço da imagem vindo do ambiente e ignora valor inválido", () => {
    expect(estimateCostUsd({ images: 2 }, { IMAGE_COST_USD: "0.1" })).toBeCloseTo(0.2, 6);
    expect(estimateCostUsd({ images: 2 }, { IMAGE_COST_USD: "abc" })).toBeCloseTo(0.08, 6);
  });
});
