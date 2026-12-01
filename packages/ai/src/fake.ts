import { STYLES, type Style, type Subcategory } from "@vesto/domain";
import type { AiCallMeta, AiProvider, Candidate, ClassifyInput, ProposeLooksInput } from "./provider.ts";
import type { AiClassification, AiLooks, AiPhotoCheck, AiReference } from "./schemas.ts";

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
}
