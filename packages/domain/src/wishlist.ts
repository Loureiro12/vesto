import { z } from "zod";
import { ItemAttributesSchema, OutfitItemSchema, type ItemAttributes, type WardrobeItem } from "./contracts.ts";
import { topStyles } from "./dna.ts";
import { AVOID_COLORS, type Affinities } from "./onboarding.ts";
import { COVERAGE_GOOD, type CoverageCategory } from "./style-gap.ts";
import type { Category, ColorFamily, RequiredSlot } from "./taxonomy.ts";

// Lista de desejos: uma peça que o usuário pensa em comprar, informada por
// foto, por descrição ou pelo link de uma loja. O app lê a peça, mede com
// código o quanto ela conversa com o estilo e com o guarda-roupa dele, e só
// então a IA dá o parecer e monta as combinações.

export const WISH_SOURCES = ["PHOTO", "TEXT", "LINK"] as const;
export type WishSource = (typeof WISH_SOURCES)[number];

export const WISH_STATUSES = ["PROCESSING", "READY", "FAILED"] as const;
export type WishStatus = (typeof WISH_STATUSES)[number];

export const WISH_VERDICTS = ["BUY", "CONSIDER", "SKIP"] as const;
export type WishVerdict = (typeof WISH_VERDICTS)[number];
export const WISH_VERDICT_LABELS: Record<WishVerdict, string> = {
  BUY: "Vale a compra",
  CONSIDER: "Vale pensar",
  SKIP: "Melhor não agora",
};

export const STORE_SEARCH_STATUSES = ["IDLE", "SEARCHING", "READY", "FAILED"] as const;
export type StoreSearchStatus = (typeof STORE_SEARCH_STATUSES)[number];

export const WISH_LIMITS = {
  /** Desejos guardados por usuário (o gatilho do banco aplica o mesmo número). */
  items: 30,
  descriptionMaxLength: 400,
  urlMaxLength: 2000,
  /** Peças do guarda-roupa enviadas à IA junto com o desejo. */
  maxWardrobeCandidates: 40,
  maxOutfits: 3,
  maxOffers: 6,
  /** Cada busca em lojas usa a busca na web da IA, que é cobrada à parte. */
  storeSearchesPerMonth: 15,
} as const;

/** Referência da peça desejada na lista enviada à IA (as do guarda-roupa são p1, p2...). */
export const WISH_REF = "nova";
/** Identificador da peça desejada dentro das combinações gravadas. */
export const WISH_ITEM_ID = "wish";

// Cores que combinam com qualquer outra. HEURÍSTICA: o handoff não define
// harmonia de cores; a regra completa fica com a IA, e este filtro só evita
// contar como "combina" um par que claramente briga.
const NEUTRALS: ReadonlySet<ColorFamily> = new Set(["BLACK", "WHITE", "GRAY", "BEIGE", "BROWN", "NAVY"]);

type Pairable = Pick<ItemAttributes, "category" | "subcategory" | "colorPrimary" | "pattern" | "formalityMin" | "formalityMax" | "climates">;

/** As duas peças podem aparecer no mesmo look? */
export function pairsWith(a: Pairable, b: Pairable): boolean {
  if (a.category === b.category && a.category !== "ACCESSORY") return false;
  if (a.category === "ACCESSORY" && b.category === "ACCESSORY" && a.subcategory === b.subcategory) return false;
  if (a.category === "FULL_BODY" || b.category === "FULL_BODY") return false;
  // Precisam servir para a mesma ocasião...
  if (a.formalityMax < b.formalityMin || b.formalityMax < a.formalityMin) return false;
  // ...e para o mesmo clima (acessório não depende de clima).
  if (a.category !== "ACCESSORY" && b.category !== "ACCESSORY" && !a.climates.some((c) => b.climates.includes(c))) return false;
  if (a.pattern !== "SOLID" && b.pattern !== "SOLID") return false;
  const fa = a.colorPrimary.family;
  const fb = b.colorPrimary.family;
  if (!NEUTRALS.has(fa) && !NEUTRALS.has(fb) && fa !== fb) return false;
  return true;
}

export const WishFitSchema = z.object({
  /** 0 a 100: nota geral usada para ordenar a lista. */
  score: z.number().int(),
  /** 0 a 100: o quanto a peça pertence ao estilo que ele quer ter; null sem DNA. */
  styleFit: z.number().int().nullable(),
  /** 0 a 100: o quanto pertence ao estilo que ele já usa; null sem DNA. */
  currentFit: z.number().int().nullable(),
  /** Peças disponíveis do guarda-roupa que podem dividir um look com ela. */
  pairCount: z.number().int(),
  /** Peças disponíveis de outras categorias (o total possível de pares). */
  pairTotal: z.number().int(),
  pairs: z.array(z.object({ category: z.string(), matching: z.number().int(), total: z.number().int() })),
  /** Looks completos (cima, baixo e calçado) que passam a existir com ela. */
  outfitCount: z.number().int(),
  /** Peças parecidas que ele já tem: mesma subcategoria e mesma família de cor. */
  similar: z.array(z.object({ id: z.string(), name: z.string() })),
  /** A categoria dela está abaixo do mínimo de cobertura do guarda-roupa. */
  fillsGap: z.boolean(),
  /** A cor principal está entre as que ele disse que evita. */
  avoidedColor: z.boolean(),
  wardrobeCount: z.number().int(),
});
export type WishFit = z.infer<typeof WishFitSchema>;

function alignment(attributes: Pick<ItemAttributes, "styleAffinities">, affinities: Affinities | null): number | null {
  const targets = affinities ? topStyles(affinities) : [];
  if (targets.length === 0) return null;
  const top = affinities![targets[0]!]!;
  // Mesma conta do Style Gap: o melhor encaixe em um dos estilos de destino.
  return Math.round(100 * Math.max(...targets.map((s) => (affinities![s]! / top) * (attributes.styleAffinities[s] ?? 0))));
}

const OUTFIT_COUNT_CAP = 999;

function countOutfits(wish: ItemAttributes, available: WardrobeItem[]): number {
  const of = (category: RequiredSlot): Pairable[] =>
    wish.category === category ? [wish] : available.filter((i) => i.category === category && pairsWith(wish, i));
  const tops = of("TOP");
  const bottoms = of("BOTTOM");
  const shoes = of("FOOTWEAR");
  let count = 0;
  for (const top of tops) {
    for (const bottom of bottoms) {
      if (!pairsWith(top, bottom)) continue;
      for (const shoe of shoes) {
        if (pairsWith(top, shoe) && pairsWith(bottom, shoe)) count += 1;
        if (count >= OUTFIT_COUNT_CAP) return count;
      }
    }
  }
  return count;
}

export type WishFitContext = {
  current: Affinities | null;
  desired: Affinities | null;
  /** Códigos de AVOID_COLORS gravados no perfil. */
  avoidedColors: string[];
};

/**
 * Medida determinística de quanto a peça desejada conversa com o estilo e com
 * o guarda-roupa. É o que sustenta o parecer: a IA recebe estes números e não
 * pode contradizê-los.
 */
export function computeWishFit(wish: ItemAttributes, items: WardrobeItem[], context: WishFitContext): WishFit {
  const active = items.filter((i) => i.availability !== "ARCHIVED");
  const available = active.filter((i) => i.availability === "AVAILABLE" && i.category !== "FULL_BODY");
  const others = available.filter((i) => i.category !== wish.category || wish.category === "ACCESSORY");

  const categories = [...new Set(others.map((i) => i.category))] as Category[];
  const pairs = categories.map((category) => {
    const inCategory = others.filter((i) => i.category === category);
    return { category, total: inCategory.length, matching: inCategory.filter((i) => pairsWith(wish, i)).length };
  });
  const pairCount = pairs.reduce((sum, p) => sum + p.matching, 0);
  const pairTotal = others.length;

  const similar = active
    .filter((i) => i.subcategory === wish.subcategory && i.colorPrimary.family === wish.colorPrimary.family)
    .slice(0, 5)
    .map((i) => ({ id: i.id, name: i.name }));

  const minimum = COVERAGE_GOOD[wish.category as CoverageCategory];
  const owned = available.filter((i) => i.category === wish.category).length;
  const fillsGap = minimum !== undefined && owned < minimum;
  const avoidedFamilies = context.avoidedColors.flatMap((code) => AVOID_COLORS.find((c) => c.code === code)?.family ?? []);
  const avoidedColor = avoidedFamilies.includes(wish.colorPrimary.family);

  const styleFit = alignment(wish, context.desired);
  const currentFit = alignment(wish, context.current);

  // Nota geral. HEURÍSTICA: metade estilo, metade versatilidade, com ajustes
  // pequenos por repetição, lacuna e cor evitada. Sem DNA ou sem guarda-roupa,
  // a parte que falta vale 50 (neutro).
  const style = styleFit ?? 50;
  const versatility = pairTotal === 0 ? 50 : Math.min(100, Math.round((100 * pairCount) / pairTotal));
  let score = Math.round(0.5 * style + 0.5 * versatility);
  if (similar.length > 0) score -= 15;
  if (fillsGap) score += 8;
  if (avoidedColor) score -= 20;

  return {
    score: Math.max(0, Math.min(100, score)),
    styleFit,
    currentFit,
    pairCount,
    pairTotal,
    pairs,
    outfitCount: countOutfits(wish, available),
    similar,
    fillsGap,
    avoidedColor,
    wardrobeCount: active.length,
  };
}

/**
 * Peças do guarda-roupa que vão para a IA: só as disponíveis que podem dividir
 * um look com o desejo, com as categorias obrigatórias garantidas primeiro.
 */
export function wishCandidates(wish: ItemAttributes, items: WardrobeItem[]): WardrobeItem[] {
  const matching = items.filter((i) => i.availability === "AVAILABLE" && i.category !== "FULL_BODY" && pairsWith(wish, i));
  const perCategory = Math.ceil(WISH_LIMITS.maxWardrobeCandidates / 4);
  const picked: WardrobeItem[] = [];
  for (const category of ["TOP", "BOTTOM", "FOOTWEAR", "OUTERWEAR", "ACCESSORY"] as const) {
    picked.push(...matching.filter((i) => i.category === category).slice(0, category === "ACCESSORY" ? 4 : perCategory));
  }
  return picked.slice(0, WISH_LIMITS.maxWardrobeCandidates);
}

export const WishOutfitSchema = z.object({
  name: z.string(),
  /** itemId é o id da peça do guarda-roupa, ou WISH_ITEM_ID para a peça desejada. */
  items: z.array(OutfitItemSchema),
  explanation: z.string(),
});
export type WishOutfit = z.infer<typeof WishOutfitSchema>;

export const WishAnalysisSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  reasons: z.array(z.string()),
  cautions: z.array(z.string()),
  outfits: z.array(WishOutfitSchema),
  /** Texto de busca para encontrar a peça em lojas. */
  searchQuery: z.string(),
});
export type WishAnalysis = z.infer<typeof WishAnalysisSchema>;

export const StoreOfferSchema = z.object({
  store: z.string(),
  title: z.string(),
  url: z.string(),
  /** Como a loja mostra, por exemplo "R$ 199,90"; null quando a busca não trouxe preço. */
  price: z.string().nullable(),
});
export type StoreOffer = z.infer<typeof StoreOfferSchema>;

/** O que foi lido da página da loja quando o desejo veio de um link. */
export const WishPageSchema = z.object({
  title: z.string().nullable(),
  site: z.string().nullable(),
  price: z.string().nullable(),
});
export type WishPage = z.infer<typeof WishPageSchema>;

/** Linha de public.wishlist_items como o PostgREST devolve. */
export type WishRow = {
  id: string;
  user_id: string;
  status: WishStatus;
  failure_reason: string | null;
  source: WishSource;
  description: string | null;
  product_url: string | null;
  image_path: string | null;
  original_filename: string | null;
  page: WishPage | null;
  attributes: unknown;
  fit: unknown;
  verdict: WishVerdict | null;
  analysis: unknown;
  stores: unknown;
  stores_status: StoreSearchStatus;
  stores_note: string | null;
  stores_searched_at: string | null;
  purchased_at: string | null;
  wardrobe_item_id: string | null;
  analyzed_at: string | null;
  created_at: string;
  updated_at: string;
};

export const WISH_COLUMNS =
  "id,user_id,status,failure_reason,source,description,product_url,image_path,original_filename,page,attributes,fit,verdict," +
  "analysis,stores,stores_status,stores_note,stores_searched_at,purchased_at,wardrobe_item_id,analyzed_at,created_at,updated_at";

export type ParsedWish = {
  attributes: ItemAttributes | null;
  fit: WishFit | null;
  analysis: WishAnalysis | null;
  stores: StoreOffer[];
};

/** Lê os campos jsonb da linha; o que estiver fora do formato vira null. */
export function parseWish(row: Pick<WishRow, "attributes" | "fit" | "analysis" | "stores">): ParsedWish {
  const attributes = ItemAttributesSchema.safeParse(row.attributes);
  const fit = WishFitSchema.safeParse(row.fit);
  const analysis = WishAnalysisSchema.safeParse(row.analysis);
  const stores = z.array(StoreOfferSchema).safeParse(row.stores);
  return {
    attributes: attributes.success ? attributes.data : null,
    fit: fit.success ? fit.data : null,
    analysis: analysis.success ? analysis.data : null,
    stores: stores.success ? stores.data : [],
  };
}

export function wishImagePath(userId: string, wishId: string): string {
  return `users/${userId}/wishlist/${wishId}.jpg`;
}

/**
 * Aceita só endereços http(s) de sites públicos. Endereço de rede interna,
 * IP literal e nomes locais ficam de fora: a função lê a página pelo servidor.
 */
export function normalizeProductUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > WISH_LIMITS.urlMaxLength) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".")) return null;
  if (/^[0-9.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|test|invalid|example)$/.test(host)) return null;
  return url.toString();
}

/** Nome da loja a partir do endereço: "www.loja.com.br" vira "loja.com.br". */
export function storeNameFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Loja";
  }
}

/** Resposta de POST /functions/v1/analyze-wish. */
export const AnalyzeWishResponseSchema = z.object({
  wishId: z.uuid(),
  status: z.enum(["READY", "FAILED"]),
  provider: z.string(),
  verdict: z.enum(WISH_VERDICTS).nullable(),
  failureReason: z.string().nullable(),
});
export type AnalyzeWishResponse = z.infer<typeof AnalyzeWishResponseSchema>;

/** Resposta de POST /functions/v1/find-wish-stores. */
export const FindWishStoresResponseSchema = z.object({
  wishId: z.uuid(),
  status: z.enum(["READY", "FAILED"]),
  provider: z.string(),
  offers: z.array(StoreOfferSchema),
  note: z.string().nullable(),
  usage: z.object({ used: z.number().int(), limit: z.number().int() }),
});
export type FindWishStoresResponse = z.infer<typeof FindWishStoresResponseSchema>;
