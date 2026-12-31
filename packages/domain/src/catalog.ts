import type { ItemAttributes, WardrobeItem } from "./contracts.ts";
import { categoryOf, type Climate, type ColorFamily, type Material, type Pattern, type RequiredSlot, type Style, type Subcategory } from "./taxonomy.ts";

// Catálogo de peças básicas. Tem dois usos: sugerir o que falta quando o usuário
// pede um look e não tem parte de cima, de baixo ou calçado, e a lista em que
// quem acabou de entrar marca o que já tem (first-look.ts). Cada peça tem a
// mesma ficha de uma peça do guarda-roupa, então as regras de ocasião, clima e
// composição valem para ela também. As fotos ficam no app
// (apps/mobile/src/lib/catalog-images.ts), com o id como nome do arquivo.
// Não mude o id de uma peça: ele fica gravado nas sugestões já feitas e nas
// peças marcadas (wardrobe_items.catalog_id).

const COLORS = {
  white: { name: "Branco", family: "WHITE", hex: "#F7F7F4" },
  offwhite: { name: "Off-white", family: "WHITE", hex: "#EFE9DC" },
  black: { name: "Preto", family: "BLACK", hex: "#1F2022" },
  gray: { name: "Cinza", family: "GRAY", hex: "#9A9C9E" },
  charcoal: { name: "Cinza-escuro", family: "GRAY", hex: "#4B4E52" },
  navy: { name: "Azul-marinho", family: "NAVY", hex: "#22304C" },
  lightblue: { name: "Azul-claro", family: "BLUE", hex: "#A9C1DF" },
  denim: { name: "Azul", family: "BLUE", hex: "#4A6C96" },
  darkdenim: { name: "Azul-escuro", family: "NAVY", hex: "#2B3A55" },
  beige: { name: "Bege", family: "BEIGE", hex: "#CDB993" },
  olive: { name: "Verde-oliva", family: "GREEN", hex: "#646B47" },
  brown: { name: "Marrom", family: "BROWN", hex: "#7A4B2C" },
  darkbrown: { name: "Marrom-escuro", family: "BROWN", hex: "#4C3324" },
  red: { name: "Vermelho", family: "RED", hex: "#8F3A36" },
} as const satisfies Record<string, { name: string; family: ColorFamily; hex: string }>;

const CLIMATE_CODES: Record<string, Climate> = { H: "HOT", M: "MILD", C: "COLD" };

export type CatalogPiece = { id: string; attributes: ItemAttributes & { category: RequiredSlot } };

function piece(
  id: string,
  name: string,
  subcategory: Subcategory,
  color: keyof typeof COLORS,
  [formalityMin, formalityMax]: [number, number],
  climates: string,
  material: Material,
  styleAffinities: Partial<Record<Style, number>>,
  pattern: Pattern = "SOLID",
): CatalogPiece {
  return {
    id,
    attributes: {
      name,
      category: categoryOf(subcategory) as RequiredSlot,
      subcategory,
      colorPrimary: { ...COLORS[color] },
      colorsSecondary: [],
      pattern,
      formalityMin,
      formalityMax,
      climates: [...climates].map((c) => CLIMATE_CODES[c]!),
      material,
      materialInferred: false,
      fit: "REGULAR",
      fitInferred: false,
      layer: subcategory === "SWEATER" || subcategory === "KNIT" ? "MID" : "BASE",
      styleAffinities,
    },
  };
}

export const CATALOG: readonly CatalogPiece[] = [
  // Parte de cima
  piece("camiseta-branca", "Camiseta branca", "T_SHIRT", "white", [1, 3], "HM", "COTTON", { CASUAL: 0.9, MINIMALIST: 0.9, STREETWEAR: 0.6, CONTEMPORARY: 0.7 }),
  piece("camiseta-preta", "Camiseta preta", "T_SHIRT", "black", [1, 3], "HM", "COTTON", { CASUAL: 0.8, MINIMALIST: 0.9, STREETWEAR: 0.8, CONTEMPORARY: 0.7 }),
  piece("camiseta-oversized-cinza", "Camiseta oversized cinza", "T_SHIRT", "gray", [1, 2], "HM", "COTTON", { STREETWEAR: 0.95, CASUAL: 0.7 }),
  piece("camiseta-esportiva", "Camiseta esportiva azul-marinho", "T_SHIRT", "navy", [1, 1], "HM", "SYNTHETIC", { SPORTY: 0.95, CASUAL: 0.4 }),
  piece("polo-marinho", "Polo azul-marinho", "POLO", "navy", [2, 3], "HM", "COTTON", { SMART_CASUAL: 0.9, OLD_MONEY: 0.8, CASUAL: 0.7, SPORTY: 0.4 }),
  piece("polo-tricot-bege", "Polo de tricô bege", "KNIT", "beige", [2, 4], "HM", "COTTON", { OLD_MONEY: 0.95, SMART_CASUAL: 0.9, CONTEMPORARY: 0.7 }),
  piece("camisa-linho-offwhite", "Camisa de linho off-white", "LINEN_SHIRT", "offwhite", [2, 4], "HM", "LINEN", { OLD_MONEY: 0.9, SMART_CASUAL: 0.9, MINIMALIST: 0.7, CASUAL: 0.6 }),
  piece("camisa-oxford-azul", "Camisa oxford azul-clara", "CASUAL_SHIRT", "lightblue", [3, 4], "HMC", "COTTON", { SMART_CASUAL: 0.95, OLD_MONEY: 0.8, CLASSIC_FORMAL: 0.5, CASUAL: 0.5 }),
  piece("camisa-social-branca", "Camisa social branca", "DRESS_SHIRT", "white", [4, 5], "HMC", "COTTON", { CLASSIC_FORMAL: 0.95, MINIMALIST: 0.7, SMART_CASUAL: 0.6, OLD_MONEY: 0.7 }),
  piece("camisa-social-azul", "Camisa social azul-clara", "DRESS_SHIRT", "lightblue", [4, 5], "HMC", "COTTON", { CLASSIC_FORMAL: 0.9, SMART_CASUAL: 0.7, OLD_MONEY: 0.7 }),
  piece("camisa-xadrez", "Camisa xadrez vermelha", "CASUAL_SHIRT", "red", [1, 3], "MC", "COTTON", { WORKWEAR: 0.9, CASUAL: 0.8, STREETWEAR: 0.5 }, "PLAID"),
  piece("henley-cinza", "Henley cinza", "HENLEY", "gray", [1, 3], "MC", "COTTON", { WORKWEAR: 0.9, CASUAL: 0.9 }),
  piece("sueter-marinho", "Suéter azul-marinho", "SWEATER", "navy", [2, 4], "MC", "WOOL", { OLD_MONEY: 0.9, SMART_CASUAL: 0.9, MINIMALIST: 0.6 }),
  piece("tricot-gola-alta-preto", "Tricô preto de gola alta", "KNIT", "black", [3, 5], "C", "WOOL", { MINIMALIST: 0.95, CONTEMPORARY: 0.9, SMART_CASUAL: 0.6 }),
  // Parte de baixo
  piece("jeans-azul", "Jeans azul reto", "JEANS", "denim", [1, 2], "MC", "DENIM", { CASUAL: 0.95, WORKWEAR: 0.8, STREETWEAR: 0.7 }),
  piece("jeans-escuro", "Jeans escuro", "JEANS", "darkdenim", [2, 3], "MC", "DENIM", { CASUAL: 0.8, SMART_CASUAL: 0.8, WORKWEAR: 0.6 }),
  piece("jeans-preto", "Jeans preto", "JEANS", "black", [2, 3], "MC", "DENIM", { STREETWEAR: 0.8, CONTEMPORARY: 0.8, MINIMALIST: 0.7 }),
  piece("chino-bege", "Chino bege", "CHINO", "beige", [2, 4], "HMC", "COTTON", { SMART_CASUAL: 0.95, OLD_MONEY: 0.9, CASUAL: 0.6 }),
  piece("chino-marinho", "Chino azul-marinho", "CHINO", "navy", [2, 4], "HMC", "COTTON", { SMART_CASUAL: 0.95, OLD_MONEY: 0.7, MINIMALIST: 0.6 }),
  piece("calca-linho-offwhite", "Calça de linho off-white", "CHINO", "offwhite", [2, 4], "H", "LINEN", { OLD_MONEY: 0.95, SMART_CASUAL: 0.7, CONTEMPORARY: 0.6 }),
  piece("alfaiataria-cinza", "Calça de alfaiataria cinza", "TAILORED_TROUSERS", "charcoal", [3, 5], "MC", "WOOL", { CLASSIC_FORMAL: 0.95, SMART_CASUAL: 0.7, OLD_MONEY: 0.7 }),
  piece("alfaiataria-preta", "Calça de alfaiataria preta", "TAILORED_TROUSERS", "black", [3, 5], "HMC", "SYNTHETIC", { CONTEMPORARY: 0.9, MINIMALIST: 0.9, CLASSIC_FORMAL: 0.8 }),
  piece("alfaiataria-marinho", "Calça de alfaiataria azul-marinho", "TAILORED_TROUSERS", "navy", [4, 5], "HMC", "WOOL", { CLASSIC_FORMAL: 0.95, OLD_MONEY: 0.7 }),
  piece("cargo-oliva", "Calça cargo verde-oliva", "CARGO", "olive", [1, 2], "HMC", "COTTON", { STREETWEAR: 0.9, WORKWEAR: 0.9, CASUAL: 0.6 }),
  piece("jogger-cinza", "Jogger cinza", "JOGGER", "gray", [1, 2], "MC", "COTTON", { SPORTY: 0.95, STREETWEAR: 0.7, CASUAL: 0.6 }),
  piece("bermuda-bege", "Bermuda bege", "CASUAL_SHORTS", "beige", [1, 2], "H", "COTTON", { CASUAL: 0.9, OLD_MONEY: 0.5, SMART_CASUAL: 0.5 }),
  piece("bermuda-esportiva-preta", "Bermuda esportiva preta", "SPORT_SHORTS", "black", [1, 1], "H", "SYNTHETIC", { SPORTY: 0.95, STREETWEAR: 0.5 }),
  // Calçado
  piece("tenis-branco", "Tênis branco", "CASUAL_SNEAKER", "white", [1, 3], "HMC", "LEATHER", { MINIMALIST: 0.95, CASUAL: 0.9, SMART_CASUAL: 0.7, CONTEMPORARY: 0.8 }),
  piece("tenis-lona-preto", "Tênis de lona preto", "CASUAL_SNEAKER", "black", [1, 2], "HMC", "COTTON", { STREETWEAR: 0.9, CASUAL: 0.9, WORKWEAR: 0.4 }),
  piece("tenis-corrida-cinza", "Tênis esportivo cinza", "SPORT_SNEAKER", "gray", [1, 2], "HMC", "SYNTHETIC", { SPORTY: 0.95, STREETWEAR: 0.6 }),
  piece("sneaker-robusto", "Sneaker robusto off-white", "SNEAKER", "offwhite", [1, 3], "HMC", "LEATHER", { STREETWEAR: 0.95, CONTEMPORARY: 0.7 }),
  piece("tenis-camurca-marrom", "Tênis de camurça marrom", "CASUAL_SNEAKER", "brown", [2, 3], "HMC", "LEATHER", { SMART_CASUAL: 0.9, OLD_MONEY: 0.7, CASUAL: 0.7 }),
  piece("loafer-marrom", "Loafer marrom", "LOAFER", "brown", [2, 4], "HM", "LEATHER", { OLD_MONEY: 0.95, SMART_CASUAL: 0.95, CLASSIC_FORMAL: 0.5 }),
  piece("loafer-preto", "Loafer preto", "LOAFER", "black", [3, 5], "HM", "LEATHER", { CONTEMPORARY: 0.9, CLASSIC_FORMAL: 0.7, MINIMALIST: 0.8 }),
  piece("mocassim-bege", "Mocassim de camurça bege", "MOCCASIN", "beige", [2, 3], "HM", "LEATHER", { OLD_MONEY: 0.9, SMART_CASUAL: 0.8 }),
  piece("derby-marrom", "Derby marrom", "DERBY", "darkbrown", [3, 5], "HMC", "LEATHER", { CLASSIC_FORMAL: 0.85, SMART_CASUAL: 0.8, OLD_MONEY: 0.7 }),
  piece("oxford-preto", "Oxford preto", "OXFORD", "black", [4, 5], "HMC", "LEATHER", { CLASSIC_FORMAL: 0.95, MINIMALIST: 0.4 }),
  piece("bota-chelsea-marrom", "Bota chelsea marrom", "BOOT", "darkbrown", [2, 4], "MC", "LEATHER", { SMART_CASUAL: 0.8, CONTEMPORARY: 0.8, WORKWEAR: 0.5 }),
  piece("bota-trabalho-caramelo", "Bota de cadarço caramelo", "BOOT", "brown", [1, 3], "MC", "LEATHER", { WORKWEAR: 0.95, CASUAL: 0.7 }),
  piece("sandalia-couro", "Sandália de couro marrom", "SANDAL", "brown", [1, 2], "H", "LEATHER", { CASUAL: 0.8, OLD_MONEY: 0.4 }),
];

const BY_ID = new Map(CATALOG.map((p) => [p.id, p]));
export const catalogPiece = (id: string | null | undefined): CatalogPiece | undefined => (id ? BY_ID.get(id) : undefined);

/** No pedido à IA e na validação, a peça do catálogo entra com este prefixo no id. */
const PREFIX = "catalog:";
export const catalogItemId = (id: string): string => PREFIX + id;
export const catalogIdOf = (itemId: string): string | null => (itemId.startsWith(PREFIX) ? itemId.slice(PREFIX.length) : null);

export const toCatalogItem = (p: CatalogPiece): WardrobeItem => ({ ...p.attributes, id: catalogItemId(p.id), availability: "AVAILABLE" });
