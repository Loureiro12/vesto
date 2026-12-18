// Taxonomia fechada e versionada (seção 11 do handoff). Os códigos são a fonte
// de verdade; os rótulos em português são só para exibição.
export const TAXONOMY_VERSION = "poc-1";

export const CATEGORIES = [
  "TOP",
  "BOTTOM",
  "FOOTWEAR",
  "OUTERWEAR",
  "ACCESSORY",
  "FULL_BODY",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  TOP: "Parte de cima",
  BOTTOM: "Parte de baixo",
  FOOTWEAR: "Calçado",
  OUTERWEAR: "Casaco",
  ACCESSORY: "Acessório",
  FULL_BODY: "Conjunto",
};

export const SUBCATEGORY_LABELS = {
  TOP: {
    T_SHIRT: "Camiseta",
    POLO: "Polo",
    TANK_TOP: "Regata",
    CASUAL_SHIRT: "Camisa casual",
    DRESS_SHIRT: "Camisa social",
    LINEN_SHIRT: "Camisa de linho",
    HENLEY: "Henley",
    SWEATER: "Suéter",
    KNIT: "Tricot",
  },
  BOTTOM: {
    JEANS: "Jeans",
    CHINO: "Chino",
    TAILORED_TROUSERS: "Alfaiataria",
    CARGO: "Cargo",
    JOGGER: "Jogger",
    DENIM_SHORTS: "Bermuda jeans",
    CASUAL_SHORTS: "Bermuda casual",
    SPORT_SHORTS: "Bermuda esportiva",
  },
  FOOTWEAR: {
    CASUAL_SNEAKER: "Tênis casual",
    SPORT_SNEAKER: "Tênis esportivo",
    SNEAKER: "Sneaker",
    LOAFER: "Loafer",
    MOCCASIN: "Mocassim",
    OXFORD: "Oxford",
    DERBY: "Derby",
    BOOT: "Bota",
    SANDAL: "Sandália",
    FLIP_FLOP: "Chinelo",
  },
  OUTERWEAR: {
    BLAZER: "Blazer",
    DENIM_JACKET: "Jaqueta jeans",
    LEATHER_JACKET: "Jaqueta de couro",
    BOMBER: "Bomber",
    OVERCOAT: "Sobretudo",
    WINDBREAKER: "Corta-vento",
    CARDIGAN: "Cardigan",
    HOODIE: "Moletom",
  },
  ACCESSORY: {
    WATCH: "Relógio",
    BELT: "Cinto",
    SUNGLASSES: "Óculos",
    CAP: "Boné",
    HAT: "Chapéu",
    BRACELET: "Pulseira",
    NECKLACE: "Colar",
    RING: "Anel",
    TIE: "Gravata",
    SCARF: "Lenço",
  },
  FULL_BODY: {
    SUIT: "Terno",
    COSTUME: "Costume",
    MATCHING_SET: "Conjunto",
  },
} as const satisfies Record<Category, Record<string, string>>;

type SubcategoryMap = typeof SUBCATEGORY_LABELS;
export type Subcategory = { [C in Category]: keyof SubcategoryMap[C] }[Category];

const SUBCATEGORY_TO_CATEGORY = new Map<string, Category>();
const SUBCATEGORY_LABEL = new Map<string, string>();
for (const category of CATEGORIES) {
  for (const [code, label] of Object.entries(SUBCATEGORY_LABELS[category])) {
    SUBCATEGORY_TO_CATEGORY.set(code, category);
    SUBCATEGORY_LABEL.set(code, label);
  }
}

export const SUBCATEGORIES = [...SUBCATEGORY_TO_CATEGORY.keys()] as [
  Subcategory,
  ...Subcategory[],
];

export function subcategoriesOf(category: Category): Subcategory[] {
  return Object.keys(SUBCATEGORY_LABELS[category]) as Subcategory[];
}

/** Os códigos de subcategoria são únicos, então a categoria é derivada deles. */
export function categoryOf(subcategory: Subcategory): Category {
  const category = SUBCATEGORY_TO_CATEGORY.get(subcategory);
  if (!category) throw new Error(`Subcategoria desconhecida: ${subcategory}`);
  return category;
}

export function subcategoryLabel(subcategory: string): string {
  return SUBCATEGORY_LABEL.get(subcategory) ?? subcategory;
}

export const STYLES = [
  "CASUAL",
  "SMART_CASUAL",
  "STREETWEAR",
  "MINIMALIST",
  "OLD_MONEY",
  "CLASSIC_FORMAL",
  "SPORTY",
  "CONTEMPORARY",
  "WORKWEAR",
] as const;
export type Style = (typeof STYLES)[number];

export const STYLE_LABELS: Record<Style, string> = {
  CASUAL: "Casual básico",
  SMART_CASUAL: "Casual elegante",
  STREETWEAR: "Streetwear",
  MINIMALIST: "Minimalista",
  OLD_MONEY: "Old money",
  CLASSIC_FORMAL: "Social clássico",
  SPORTY: "Esportivo",
  CONTEMPORARY: "Contemporâneo",
  WORKWEAR: "Workwear",
};

/** Formalidade de 1 a 5; cada peça tem um intervalo [min, max]. */
export const FORMALITY_LEVELS = [1, 2, 3, 4, 5] as const;
export type Formality = (typeof FORMALITY_LEVELS)[number];

export const FORMALITY_LABELS: Record<Formality, string> = {
  1: "Muito casual",
  2: "Casual",
  3: "Smart casual",
  4: "Business casual",
  5: "Formal",
};

export function formalityRangeLabel(min: number, max: number): string {
  const lo = FORMALITY_LABELS[min as Formality] ?? String(min);
  const hi = FORMALITY_LABELS[max as Formality] ?? String(max);
  return min === max ? lo : `${lo} a ${hi.toLowerCase()}`;
}

export const FITS = ["SLIM", "REGULAR", "RELAXED", "OVERSIZED", "UNKNOWN"] as const;
export type Fit = (typeof FITS)[number];
export const FIT_LABELS: Record<Fit, string> = {
  SLIM: "Slim",
  REGULAR: "Regular",
  RELAXED: "Relaxed",
  OVERSIZED: "Oversized",
  UNKNOWN: "Não identificada",
};

export const PATTERNS = [
  "SOLID",
  "STRIPED",
  "PLAID",
  "FLORAL",
  "GEOMETRIC",
  "GRAPHIC",
  "OTHER",
] as const;
export type Pattern = (typeof PATTERNS)[number];
export const PATTERN_LABELS: Record<Pattern, string> = {
  SOLID: "Lisa",
  STRIPED: "Listrada",
  PLAID: "Xadrez",
  FLORAL: "Floral",
  GEOMETRIC: "Geométrica",
  GRAPHIC: "Gráfica",
  OTHER: "Outra",
};

export const MATERIALS = [
  "COTTON",
  "LINEN",
  "DENIM",
  "WOOL",
  "LEATHER",
  "SYNTHETIC",
  "OTHER",
  "UNKNOWN",
] as const;
export type Material = (typeof MATERIALS)[number];
export const MATERIAL_LABELS: Record<Material, string> = {
  COTTON: "Algodão",
  LINEN: "Linho",
  DENIM: "Jeans",
  WOOL: "Lã",
  LEATHER: "Couro",
  SYNTHETIC: "Sintético",
  OTHER: "Outro",
  UNKNOWN: "Não identificado",
};

export const CLIMATES = ["HOT", "MILD", "COLD"] as const;
export type Climate = (typeof CLIMATES)[number];
export const CLIMATE_LABELS: Record<Climate, string> = {
  HOT: "Quente",
  MILD: "Ameno",
  COLD: "Frio",
};

/**
 * Faixas de temperatura para o clima automático, em °C. HEURÍSTICA DA POC: o
 * handoff mostra 24° como "ameno" e não define os limites.
 */
export const CLIMATE_THRESHOLDS = { coldBelow: 16, hotFrom: 26 } as const;

export function climateFromTemperature(celsius: number): Climate {
  if (celsius < CLIMATE_THRESHOLDS.coldBelow) return "COLD";
  return celsius >= CLIMATE_THRESHOLDS.hotFrom ? "HOT" : "MILD";
}

export const LAYERS = ["BASE", "MID", "OUTER"] as const;
export type Layer = (typeof LAYERS)[number];
export const LAYER_LABELS: Record<Layer, string> = {
  BASE: "Base",
  MID: "Intermediária",
  OUTER: "Externa",
};

export const AVAILABILITIES = [
  "AVAILABLE",
  "DIRTY",
  "LAUNDRY",
  "UNAVAILABLE",
  "ARCHIVED",
] as const;
export type Availability = (typeof AVAILABILITIES)[number];
export const AVAILABILITY_LABELS: Record<Availability, string> = {
  AVAILABLE: "Disponível",
  DIRTY: "Suja",
  LAUNDRY: "Lavanderia",
  UNAVAILABLE: "Indisponível",
  ARCHIVED: "Arquivada",
};

export const COLOR_FAMILIES = [
  "BLACK",
  "WHITE",
  "GRAY",
  "BEIGE",
  "BROWN",
  "NAVY",
  "BLUE",
  "GREEN",
  "RED",
  "PINK",
  "PURPLE",
  "YELLOW",
  "ORANGE",
  "MULTICOLOR",
] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

export const ITEM_STATUSES = [
  "UPLOADING",
  "QUEUED",
  "PROCESSING",
  "REVIEW_REQUIRED",
  "FAILED",
  "READY",
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const OCCASIONS = [
  "EVERYDAY",
  "WORK",
  "MEETING",
  "DATE",
  "RESTAURANT",
  "PARTY",
  "WEDDING",
  "TRAVEL",
  "OTHER",
] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const OCCASION_LABELS: Record<Occasion, string> = {
  EVERYDAY: "Dia a dia",
  WORK: "Trabalho",
  MEETING: "Reunião",
  DATE: "Encontro",
  RESTAURANT: "Restaurante",
  PARTY: "Festa",
  WEDDING: "Casamento",
  TRAVEL: "Viagem",
  OTHER: "Outra",
};

/**
 * Faixa de formalidade aceita por ocasião. HEURÍSTICA DA POC: o handoff não
 * define estes números; precisam ser validados com especialista (seção 16).
 */
export const OCCASION_FORMALITY: Record<Occasion, readonly [number, number]> = {
  EVERYDAY: [1, 3],
  WORK: [2, 4],
  MEETING: [3, 5],
  DATE: [2, 4],
  RESTAURANT: [2, 4],
  PARTY: [2, 4],
  WEDDING: [4, 5],
  TRAVEL: [1, 3],
  OTHER: [1, 5],
};

/**
 * Quanto o tipo de look escolhido alarga a faixa da ocasião, em níveis para
 * baixo e para cima. Sem isto, "casamento com pegada street" nunca receberia um
 * tênis: a peça sairia antes de chegar ao stylist. HEURÍSTICA DA POC.
 */
export const STYLE_FORMALITY_SLACK: Record<Style, readonly [down: number, up: number]> = {
  CASUAL: [1, 0],
  SMART_CASUAL: [0, 0],
  STREETWEAR: [1, 0],
  MINIMALIST: [0, 0],
  OLD_MONEY: [0, 1],
  CLASSIC_FORMAL: [0, 1],
  SPORTY: [1, 0],
  CONTEMPORARY: [0, 0],
  WORKWEAR: [1, 0],
};

export const LOOK_MODES = ["CURRENT", "TRANSITION", "IDEAL"] as const;
export type LookMode = (typeof LOOK_MODES)[number];
export const LOOK_MODE_LABELS: Record<LookMode, string> = {
  CURRENT: "Atual",
  TRANSITION: "Transição",
  IDEAL: "Ideal",
};
export const LOOK_MODE_DESCRIPTIONS: Record<LookMode, string> = {
  CURRENT: "Como você se veste hoje.",
  TRANSITION: "Um passo do seu estilo de hoje para o que você quer.",
  IDEAL: "Direto no estilo que você quer ter.",
};

export const PERIODS = ["MORNING", "AFTERNOON", "NIGHT"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABELS: Record<Period, string> = {
  MORNING: "Manhã",
  AFTERNOON: "Tarde",
  NIGHT: "Noite",
};

/** Período do dia para uma hora local (0 a 23): manhã das 5h, tarde das 12h, noite das 18h. */
export function periodFromHour(hour: number): Period {
  if (hour >= 5 && hour < 12) return "MORNING";
  return hour >= 12 && hour < 18 ? "AFTERNOON" : "NIGHT";
}

export const OUTFIT_TYPES = ["SAFE", "ELEGANT", "CREATIVE"] as const;
export type OutfitType = (typeof OUTFIT_TYPES)[number];
export const OUTFIT_TYPE_LABELS: Record<OutfitType, string> = {
  SAFE: "Seguro",
  ELEGANT: "Elegante",
  CREATIVE: "Criativo",
};

export const SLOTS = ["TOP", "BOTTOM", "FOOTWEAR", "OUTERWEAR", "ACCESSORY"] as const;
export type Slot = (typeof SLOTS)[number];

/** Categorias sem as quais não existe look. */
export const REQUIRED_SLOTS = ["TOP", "BOTTOM", "FOOTWEAR"] as const;
export type RequiredSlot = (typeof REQUIRED_SLOTS)[number];

export const LIMITS = {
  /**
   * Máximo de peças por usuário. null = sem limite (suspenso por enquanto; o
   * beta previa 50). Para voltar, ponha o número aqui e recrie o gatilho
   * wardrobe_items_limit, como explica a migration que o removeu.
   */
  items: null as number | null,
  /**
   * Máximo de fotos classificadas por usuário no mês (tentar de novo também
   * conta). null = sem limite (suspenso por enquanto; o beta previa 60). Cada
   * classificação custa uma chamada ao Claude e uma ao gerador de imagens.
   */
  classificationsPerMonth: null as number | null,
  generationsPerMonth: 30,
  activationItems: 8,
  maxAccessoriesPerLook: 3,
  maxOutfitsPerGeneration: 3,
  noteMaxLength: 280,
  occasionTextMaxLength: 160,
  /** HEURÍSTICA DA POC: o handoff deixa o limite de prévias do provador a definir. */
  previewsPerMonth: 20,
} as const;
