import { STYLES, type Style, type Subcategory } from "@vesto/domain";
import { WISH_REF, storeNameFromUrl } from "@vesto/domain";
import type {
  AiCallMeta,
  AiProvider,
  AnalyzeWardrobeInput,
  AssessWishInput,
  Candidate,
  ClassifyInput,
  DescribeWishInput,
  FindStoresInput,
  ProposeLooksInput,
  StoreSearchOutput,
} from "./provider.ts";
import type { AiClassification, AiLooks, AiPhotoCheck, AiReference, AiWardrobeAnalysis, AiWishItem, AiWishVerdict } from "./schemas.ts";

// Provedor determinístico para testes e para rodar o app sem chave da
// Anthropic. Ele NÃO olha a imagem: decide pela palavra-chave no nome do
// arquivo. Serve para exercitar o fluxo, não para avaliar a IA.

type Preset = Pick<
  AiClassification,
  "name" | "subcategory" | "colorPrimary" | "pattern" | "formalityMin" | "formalityMax" | "climates" | "material" | "layer"
> & { styles: Style[] };

const PRESETS: [keyword: string, preset: Preset][] = [
  ["camisa-linho", { name: "Camisa de linho", subcategory: "LINEN_SHIRT", colorPrimary: { name: "Off-white", family: "WHITE", hex: "#F2EEE3" }, pattern: "SOLID", formalityMin: 2, formalityMax: 4, climates: ["HOT", "MILD"], material: "LINEN", layer: "BASE", styles: ["SMART_CASUAL", "MINIMALIST", "OLD_MONEY"] }],
  ["camisa-social", { name: "Camisa social branca", subcategory: "DRESS_SHIRT", colorPrimary: { name: "Branco", family: "WHITE", hex: "#FFFFFF" }, pattern: "SOLID", formalityMin: 3, formalityMax: 5, climates: ["HOT", "MILD", "COLD"], material: "COTTON", layer: "BASE", styles: ["CLASSIC_FORMAL", "SMART_CASUAL"] }],
  ["polo", { name: "Polo marinho", subcategory: "POLO", colorPrimary: { name: "Azul-marinho", family: "NAVY", hex: "#1F2A44" }, pattern: "SOLID", formalityMin: 2, formalityMax: 3, climates: ["HOT", "MILD"], material: "COTTON", layer: "BASE", styles: ["SMART_CASUAL", "CASUAL", "OLD_MONEY"] }],
  ["camiseta", { name: "Camiseta preta", subcategory: "T_SHIRT", colorPrimary: { name: "Preto", family: "BLACK", hex: "#1C1C1C" }, pattern: "SOLID", formalityMin: 1, formalityMax: 3, climates: ["HOT", "MILD"], material: "COTTON", layer: "BASE", styles: ["CASUAL", "MINIMALIST", "STREETWEAR"] }],
  ["chino", { name: "Chino bege", subcategory: "CHINO", colorPrimary: { name: "Bege", family: "BEIGE", hex: "#C8B897" }, pattern: "SOLID", formalityMin: 2, formalityMax: 4, climates: ["HOT", "MILD", "COLD"], material: "COTTON", layer: "BASE", styles: ["SMART_CASUAL", "OLD_MONEY", "CASUAL"] }],
  ["jeans", { name: "Jeans azul", subcategory: "JEANS", colorPrimary: { name: "Azul", family: "BLUE", hex: "#3B5B8C" }, pattern: "SOLID", formalityMin: 1, formalityMax: 3, climates: ["MILD", "COLD"], material: "DENIM", layer: "BASE", styles: ["CASUAL", "STREETWEAR", "WORKWEAR"] }],
  ["alfaiataria", { name: "Alfaiataria cinza", subcategory: "TAILORED_TROUSERS", colorPrimary: { name: "Cinza", family: "GRAY", hex: "#6E7278" }, pattern: "SOLID", formalityMin: 3, formalityMax: 5, climates: ["HOT", "MILD", "COLD"], material: "WOOL", layer: "BASE", styles: ["CLASSIC_FORMAL", "SMART_CASUAL", "MINIMALIST"] }],
  ["loafer", { name: "Loafer marrom", subcategory: "LOAFER", colorPrimary: { name: "Marrom", family: "BROWN", hex: "#6B4226" }, pattern: "SOLID", formalityMin: 3, formalityMax: 4, climates: ["HOT", "MILD", "COLD"], material: "LEATHER", layer: "BASE", styles: ["SMART_CASUAL", "OLD_MONEY", "CLASSIC_FORMAL"] }],
  ["tenis", { name: "Tênis branco", subcategory: "CASUAL_SNEAKER", colorPrimary: { name: "Branco", family: "WHITE", hex: "#F7F7F5" }, pattern: "SOLID", formalityMin: 1, formalityMax: 3, climates: ["HOT", "MILD", "COLD"], material: "LEATHER", layer: "BASE", styles: ["CASUAL", "MINIMALIST", "STREETWEAR"] }],
  ["jaqueta", { name: "Jaqueta oliva", subcategory: "BOMBER", colorPrimary: { name: "Verde-oliva", family: "GREEN", hex: "#5B6341" }, pattern: "SOLID", formalityMin: 2, formalityMax: 3, climates: ["MILD", "COLD"], material: "SYNTHETIC", layer: "OUTER", styles: ["CASUAL", "WORKWEAR", "STREETWEAR"] }],
];

const FALLBACK: Preset = { name: "Camiseta", subcategory: "T_SHIRT" as Subcategory, colorPrimary: { name: "Cinza", family: "GRAY", hex: "#9A9A9A" }, pattern: "SOLID", formalityMin: 1, formalityMax: 3, climates: ["HOT", "MILD"], material: "UNKNOWN", layer: "BASE", styles: ["CASUAL"] };

const META: AiCallMeta = { model: null, usage: { inputTokens: 0, outputTokens: 0 } };

function slug(filename: string): string {
  return filename
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-");
}

function fromPreset(preset: Preset, overrides: Partial<AiClassification> = {}): AiClassification {
  const { styles, ...attributes } = preset;
  return {
    usable: true,
    rejectionReason: "NONE",
    rejectionDetail: "",
    ...attributes,
    colorsSecondary: [],
    materialInferred: true,
    fit: "REGULAR",
    fitInferred: true,
    styleAffinities: Object.fromEntries(STYLES.map((s) => [s, styles.includes(s) ? 0.8 : 0.2])) as Record<Style, number>,
    ...overrides,
  };
}

const NAMES = { SAFE: "Básico certeiro", ELEGANT: "Um degrau acima", CREATIVE: "Fora do óbvio" } as const;

export class FakeProvider implements AiProvider {
  readonly name = "fake";

  async classifyItem(input: ClassifyInput): Promise<AiCallMeta & { output: AiClassification }> {
    const name = slug(input.filename ?? "");
    if (name.includes("varias-pecas")) {
      return { ...META, output: fromPreset(FALLBACK, { usable: false, rejectionReason: "MULTIPLE_ITEMS", rejectionDetail: "Há mais de uma peça na foto." }) };
    }
    if (name.includes("escura")) {
      return { ...META, output: fromPreset(FALLBACK, { usable: false, rejectionReason: "TOO_DARK_OR_BLURRY", rejectionDetail: "A foto está escura." }) };
    }
    const preset = PRESETS.find(([keyword]) => name.includes(keyword))?.[1] ?? FALLBACK;
    return { ...META, output: fromPreset(preset) };
  }

  async checkPersonPhoto(input: ClassifyInput): Promise<AiCallMeta & { output: AiPhotoCheck }> {
    const name = slug(input.filename ?? "");
    return {
      ...META,
      output: {
        fullBody: !name.includes("meio-corpo"),
        lighting: !name.includes("escura"),
        singlePerson: !name.includes("grupo"),
      },
    };
  }

  async analyzeReference(input: ClassifyInput): Promise<AiCallMeta & { output: AiReference }> {
    const name = slug(input.filename ?? "");
    const formal = name.includes("social");
    const styles: Style[] = formal ? ["CLASSIC_FORMAL", "SMART_CASUAL"] : ["SMART_CASUAL", "MINIMALIST"];
    return {
      ...META,
      output: {
        usable: !name.includes("paisagem"),
        traits: formal ? ["Alfaiataria", "Tons escuros"] : ["Tons neutros", "Pouca estampa", "Calça de alfaiataria"],
        styleAffinities: Object.fromEntries(STYLES.map((s) => [s, styles.includes(s) ? 0.8 : 0.2])) as Record<Style, number>,
      },
    };
  }

  async proposeLooks(input: ProposeLooksInput): Promise<AiCallMeta & { output: AiLooks }> {
    const { candidates, requiredRef, request } = input;
    const required = candidates.find((c) => c.ref === requiredRef);
    const of = (category: Candidate["category"]) => candidates.filter((c) => c.category === category);
    const pick = (category: Candidate["category"], choose: (list: Candidate[]) => Candidate | undefined) =>
      required?.category === category ? required : choose(of(category));

    const first = (list: Candidate[]) => list[0];
    const last = (list: Candidate[]) => list[list.length - 1];
    const mostFormal = (list: Candidate[]) => [...list].sort((a, b) => b.formalityMax - a.formalityMax)[0];

    const strategies = [
      ["SAFE", first],
      ["ELEGANT", mostFormal],
      ["CREATIVE", last],
    ] as const;

    const outfits: AiLooks["outfits"] = [];
    for (const [type, choose] of strategies) {
      const top = pick("TOP", choose);
      const bottom = pick("BOTTOM", choose);
      const footwear = pick("FOOTWEAR", choose);
      if (!top || !bottom || !footwear) continue;
      const items: AiLooks["outfits"][number]["items"] = [
        { ref: top.ref, slot: "TOP" },
        { ref: bottom.ref, slot: "BOTTOM" },
        { ref: footwear.ref, slot: "FOOTWEAR" },
      ];
      const outer = pick("OUTERWEAR", first);
      if (outer && (request.climate === "COLD" || outer === required)) {
        items.push({ ref: outer.ref, slot: "OUTERWEAR" });
      }
      outfits.push({
        type,
        name: NAMES[type],
        items,
        explanation: `${top.name}, ${bottom.name} e ${footwear.name} funcionam juntos para a ocasião. (Texto do provedor fake.)`,
        stylingTips: ["Dica de exemplo do provedor fake."],
      });
    }
    return { ...META, output: { outfits, limitations: [] } };
  }

  // Decide pela descrição, pelo texto da página ou pelo nome do arquivo, nessa
  // ordem. "Camisa de linho" casa com o preset "camisa-linho": basta conter
  // todas as palavras da chave.
  async describeWish(input: DescribeWishInput): Promise<AiCallMeta & { output: AiWishItem }> {
    const name = slug([input.description, input.pageText, input.image?.filename].filter(Boolean).join(" "));
    const unusable = (reason: AiClassification["rejectionReason"], detail: string) => ({
      ...META,
      output: { ...fromPreset(FALLBACK, { usable: false, rejectionReason: reason, rejectionDetail: detail }), searchQuery: "" },
    });
    if (name.includes("varias-pecas")) return unusable("MULTIPLE_ITEMS", "Há mais de uma peça.");
    if (name.includes("nao-e-roupa") || name.replace(/-/g, "").length < 3) return unusable("NOT_CLOTHING", "Não é uma peça.");
    const preset = PRESETS.find(([keyword]) => keyword.split("-").every((part) => name.includes(part)))?.[1] ?? FALLBACK;
    return { ...META, output: { ...fromPreset(preset), searchQuery: `${preset.name.toLowerCase()} masculina` } };
  }

  async assessWish(input: AssessWishInput): Promise<AiCallMeta & { output: AiWishVerdict }> {
    const { wish, fit, candidates } = input;
    const verdict = fit.avoidedColor || fit.score < 45 ? "SKIP" : fit.score >= 70 ? "BUY" : "CONSIDER";
    const of = (category: Candidate["category"]) => candidates.filter((c) => c.category === category);
    const outfits: AiWishVerdict["outfits"] = [];
    for (const index of [0, 1, 2]) {
      const pick = (category: "TOP" | "BOTTOM" | "FOOTWEAR") => {
        if (wish.category === category) return { ref: WISH_REF, slot: category };
        const options = of(category);
        const chosen = options[index % Math.max(1, options.length)];
        return chosen ? { ref: chosen.ref, slot: category } : null;
      };
      const items = [pick("TOP"), pick("BOTTOM"), pick("FOOTWEAR")];
      if (items.some((i) => i === null)) break;
      const full = items as AiWishVerdict["outfits"][number]["items"];
      if (wish.category === "OUTERWEAR" || wish.category === "ACCESSORY") full.push({ ref: WISH_REF, slot: wish.category });
      outfits.push({ name: `Combinação ${index + 1}`, items: full, explanation: "Combinação de exemplo do provedor fake." });
    }
    return {
      ...META,
      output: {
        verdict,
        headline: verdict === "BUY" ? "Combina com o que você tem" : verdict === "CONSIDER" ? "Faz sentido em parte" : "Foge do seu guarda-roupa",
        summary: `${wish.name} combina com ${fit.pairCount} de ${fit.pairTotal} peças suas. (Texto do provedor fake.)`,
        reasons: [`Abre ${fit.outfitCount} looks novos.`],
        cautions: fit.similar.length > 0 ? [`Você já tem ${fit.similar[0]!.name}.`] : [],
        outfits,
      },
    };
  }

  /** Sugere os presets que o guarda-roupa ainda não tem, na ordem da lista. */
  async analyzeWardrobe(input: AnalyzeWardrobeInput): Promise<AiCallMeta & { output: AiWardrobeAnalysis }> {
    const owned = new Set(input.items.map((i) => `${i.subcategory}:${i.colorPrimary.family}`));
    const suggestions = PRESETS.map(([, preset]) => preset)
      .filter((preset) => !owned.has(`${preset.subcategory}:${preset.colorPrimary.family}`))
      .slice(0, input.maxSuggestions)
      .map((preset) => {
        const { usable: _usable, rejectionReason: _reason, rejectionDetail: _detail, ...ficha } = fromPreset(preset);
        return { ...ficha, description: `${preset.name.toLowerCase()} masculina`, reason: "Sugestão de exemplo do provedor fake." };
      });
    return {
      ...META,
      output: {
        headline: `Seu guarda-roupa tem ${input.items.length} peças. (Texto do provedor fake.)`,
        strengths: input.items[0] ? [`${input.items[0].name} é uma boa base.`] : [],
        gaps: input.coverage.filter((c) => !c.good).map((c) => `Pouca opção em ${c.category}.`),
        suggestions,
      },
    };
  }

  async findStores(input: FindStoresInput): Promise<AiCallMeta & { output: StoreSearchOutput }> {
    if (slug(input.query).includes("sem-resultado")) {
      return { ...META, output: { offers: [], note: "Não achamos esta peça à venda agora." } };
    }
    const q = encodeURIComponent(input.query);
    const urls = [`https://www.loja-exemplo.com.br/busca?q=${q}`, `https://www.outra-loja.com.br/produtos?busca=${q}`];
    return {
      ...META,
      output: {
        offers: urls.map((url, index) => ({
          store: storeNameFromUrl(url),
          title: `${input.query} (resultado de exemplo ${index + 1})`,
          url,
          price: index === 0 ? "R$ 199,90" : null,
        })),
        note: "Resultados de exemplo do provedor fake.",
      },
    };
  }
}
