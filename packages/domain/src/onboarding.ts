import { z } from "zod";
import { COLOR_FAMILIES, STYLES, type ColorFamily, type Style } from "./taxonomy.ts";

// Opções do onboarding (telas 03 a 07) e dos painéis de descarte e referência.

export const GOALS = ["PROFESSIONAL_IMAGE", "CONFIDENCE", "IDENTITY", "VERSATILITY", "ECONOMY", "COMFORT"] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_LABELS: Record<Goal, { title: string; hint: string }> = {
  PROFESSIONAL_IMAGE: { title: "Imagem profissional", hint: "Passar mais credibilidade no trabalho" },
  CONFIDENCE: { title: "Confiança", hint: "Sentir segurança no que estou vestindo" },
  IDENTITY: { title: "Identidade", hint: "Encontrar um estilo que seja meu" },
  VERSATILITY: { title: "Versatilidade", hint: "Combinar mais com menos peças" },
  ECONOMY: { title: "Economia", hint: "Comprar menos e aproveitar melhor" },
  COMFORT: { title: "Conforto", hint: "Vestir bem sem abrir mão do conforto" },
};

/**
 * Estilos que cada objetivo puxa no DNA (peso de 10%). HEURÍSTICA DA POC: o
 * handoff não define este mapeamento.
 */
export const GOAL_STYLES: Record<Goal, Style[]> = {
  PROFESSIONAL_IMAGE: ["CLASSIC_FORMAL", "SMART_CASUAL"],
  CONFIDENCE: ["SMART_CASUAL"],
  IDENTITY: ["CONTEMPORARY"],
  VERSATILITY: ["MINIMALIST", "CASUAL"],
  ECONOMY: ["MINIMALIST"],
  COMFORT: ["CASUAL", "SPORTY"],
};

export const ROUTINES = [
  "OFFICE",
  "HOME_OFFICE",
  "MEETINGS",
  "COLLEGE",
  "GYM",
  "DATES",
  "RESTAURANTS",
  "PARTIES",
  "TRAVEL",
  "OUTDOORS",
] as const;
export type Routine = (typeof ROUTINES)[number];
export const ROUTINE_LABELS: Record<Routine, string> = {
  OFFICE: "Trabalho presencial",
  HOME_OFFICE: "Home office",
  MEETINGS: "Reuniões",
  COLLEGE: "Faculdade",
  GYM: "Academia",
  DATES: "Encontros",
  RESTAURANTS: "Restaurantes",
  PARTIES: "Festas",
  TRAVEL: "Viagens",
  OUTDOORS: "Ar livre",
};

export const DRESS_CODES = ["FREE", "CASUAL", "FORMAL"] as const;
export type DressCode = (typeof DRESS_CODES)[number];
export const DRESS_CODE_LABELS: Record<DressCode, string> = { FREE: "Livre", CASUAL: "Casual", FORMAL: "Social" };

export const DECLARED_STYLES = ["BASIC", "URBAN", "SMART", "FORMAL", "SPORTY", "UNSURE"] as const;
export type DeclaredStyle = (typeof DECLARED_STYLES)[number];
export const DECLARED_STYLE_LABELS: Record<DeclaredStyle, { title: string; hint: string }> = {
  BASIC: { title: "Básico", hint: "Camiseta, jeans e tênis" },
  URBAN: { title: "Urbano", hint: "Peças largas, moletom, tênis chamativo" },
  SMART: { title: "Arrumado casual", hint: "Polo ou camisa, chino, sapatênis" },
  FORMAL: { title: "Social", hint: "Camisa, alfaiataria, sapato" },
  SPORTY: { title: "Esportivo", hint: "Roupa de treino no dia a dia" },
  UNSURE: { title: "Não sei dizer", hint: "O teste visual vai ajudar" },
};
/** Mapeamento sugerido na tela 05 do handoff. */
export const DECLARED_STYLE_MAP: Record<DeclaredStyle, Style | null> = {
  BASIC: "CASUAL",
  URBAN: "STREETWEAR",
  SMART: "SMART_CASUAL",
  FORMAL: "CLASSIC_FORMAL",
  SPORTY: "SPORTY",
  UNSURE: null,
};

export const AVOID_COLORS: { code: string; label: string; family: ColorFamily; hex: string }[] = [
  { code: "BLACK", label: "Preto", family: "BLACK", hex: "#202420" },
  { code: "WHITE", label: "Branco", family: "WHITE", hex: "#FFFFFF" },
  { code: "BEIGE", label: "Bege", family: "BEIGE", hex: "#D6C8B2" },
  { code: "BROWN", label: "Marrom", family: "BROWN", hex: "#7A5238" },
  { code: "NAVY", label: "Marinho", family: "NAVY", hex: "#24385A" },
  { code: "OLIVE", label: "Oliva", family: "GREEN", hex: "#70804A" },
  { code: "RED", label: "Vermelho", family: "RED", hex: "#B93A3A" },
  { code: "PINK", label: "Rosa", family: "PINK", hex: "#DDA0B4" },
  { code: "PURPLE", label: "Roxo", family: "PURPLE", hex: "#8457A8" },
  { code: "YELLOW", label: "Amarelo", family: "YELLOW", hex: "#E6C04A" },
];

export const RESTRICTIONS = ["LOOSE_FIT", "NO_DRESS_SHOES", "RUNS_HOT", "NO_PATTERNS"] as const;
export type Restriction = (typeof RESTRICTIONS)[number];
export const RESTRICTION_LABELS: Record<Restriction, string> = {
  LOOSE_FIT: "Prefiro peças mais soltas",
  NO_DRESS_SHOES: "Não uso sapato social",
  RUNS_HOT: "Sinto calor com facilidade",
  NO_PATTERNS: "Não uso estampas",
};

export const QUIZ_ANSWERS = ["WEAR", "WANT", "NICE", "NOT_ME", "UNSURE"] as const;
export type QuizAnswer = (typeof QUIZ_ANSWERS)[number];
export const QUIZ_ANSWER_LABELS: Record<QuizAnswer, string> = {
  WEAR: "Já me visto assim",
  WANT: "Gostaria de me vestir assim",
  NICE: "Acho bonito, mas não usaria",
  NOT_ME: "Não faz meu estilo",
  UNSURE: "Não tenho certeza",
};

export const DISMISS_REASONS = ["TOO_FORMAL", "TOO_CASUAL", "COLORS", "ITEM", "WEATHER", "OTHER"] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];
export const DISMISS_REASON_LABELS: Record<DismissReason, string> = {
  TOO_FORMAL: "Formal demais",
  TOO_CASUAL: "Casual demais",
  COLORS: "Não gostei das cores",
  ITEM: "Não gosto de uma peça",
  WEATHER: "Não combina com o clima",
  OTHER: "Outro motivo",
};

export const REFERENCE_LIKES = ["COLORS", "ITEM", "COMBINATION", "FIT", "ACCESSORIES", "OCCASION"] as const;
export type ReferenceLike = (typeof REFERENCE_LIKES)[number];
export const REFERENCE_LIKE_LABELS: Record<ReferenceLike, string> = {
  COLORS: "As cores",
  ITEM: "Uma peça",
  COMBINATION: "A combinação",
  FIT: "O caimento",
  ACCESSORIES: "Os acessórios",
  OCCASION: "A ocasião",
};

export const REFERENCE_INTENTS = ["CURRENT", "DESIRED"] as const;
export type ReferenceIntent = (typeof REFERENCE_INTENTS)[number];

export const QuizResponseSchema = z.object({ imageId: z.string(), answer: z.enum(QUIZ_ANSWERS) });
export type QuizResponse = z.infer<typeof QuizResponseSchema>;

/** Respostas das etapas 2 a 6, guardadas no aparelho até a conta existir. */
export const OnboardingAnswersSchema = z.object({
  goal: z.enum(GOALS),
  routines: z.array(z.enum(ROUTINES)),
  dressCode: z.enum(DRESS_CODES),
  declaredStyle: z.enum(DECLARED_STYLES),
  quiz: z.array(QuizResponseSchema),
  avoidedColors: z.array(z.string()),
  restrictions: z.array(z.enum(RESTRICTIONS)),
});
export type OnboardingAnswers = z.infer<typeof OnboardingAnswersSchema>;

export const AffinitiesSchema = z.partialRecord(z.enum(STYLES), z.number().min(0).max(1));
export type Affinities = z.infer<typeof AffinitiesSchema>;

export { COLOR_FAMILIES };

/**
 * Resume os descartes recentes em frases para o prompt, agrupando por ocasião
 * e motivo: "Formal demais em looks para Restaurante (2 vezes)".
 */
export function summarizeDismissals(rows: { occasion: string; reasons: string[] }[]): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const reason of row.reasons) {
      if (reason === "OTHER" || !(reason in DISMISS_REASON_LABELS)) continue;
      const key = `${DISMISS_REASON_LABELS[reason as DismissReason]} em looks para ${row.occasion}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([text, count]) => (count > 1 ? `${text} (${count} vezes)` : text));
}

/** Características mais frequentes entre as referências (tela 33). */
export function commonTraits(references: { traits: string[] }[], limit = 4): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const reference of references) {
    for (const trait of new Set(reference.traits.map((t) => t.trim()).filter(Boolean))) {
      const key = trait.toLowerCase();
      const entry = counts.get(key) ?? { label: trait, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((entry) => entry.label);
}

/** Estilos que as referências reforçam: média das afinidades, os dois maiores. */
export function reinforcedStyles(references: { style_affinities: Affinities }[]): Style[] {
  if (references.length === 0) return [];
  const mean = (style: Style) =>
    references.reduce((sum, r) => sum + (r.style_affinities[style] ?? 0), 0) / references.length;
  return STYLES.filter((s) => mean(s) >= 0.5)
    .sort((a, b) => mean(b) - mean(a))
    .slice(0, 2);
}

/** O que a geração de looks sabe sobre um grupo de referências (do estilo atual ou do desejado). */
export type ReferenceGroup = {
  intent: ReferenceIntent;
  count: number;
  /** Características mais repetidas, com a contagem quando aparecem em mais de uma. */
  traits: string[];
  /** Estilos que o grupo reforça. */
  styles: Style[];
};

/** Resumo das referências de estilo que acompanha o pedido de look. */
export type ReferenceInsights = {
  total: number;
  groups: ReferenceGroup[];
  /** O que o usuário marcou que gostou nelas, do mais ao menos citado. */
  liked: string[];
};

export const EMPTY_REFERENCE_INSIGHTS: ReferenceInsights = { total: 0, groups: [], liked: [] };

type ReferenceRow = { traits: string[]; style_affinities: Affinities; intent: ReferenceIntent; liked: string[] };

/**
 * Resume as referências analisadas para o pedido de look: separa as do estilo
 * desejado das do estilo atual (cada modo de look segue um grupo), conta o que
 * se repete e junta o que o usuário disse gostar nelas.
 */
export function summarizeReferences(references: ReferenceRow[]): ReferenceInsights {
  if (references.length === 0) return EMPTY_REFERENCE_INSIGHTS;
  const groups = (["DESIRED", "CURRENT"] as const).flatMap((intent): ReferenceGroup[] => {
    const group = references.filter((r) => r.intent === intent);
    if (group.length === 0) return [];
    const counts = new Map<string, { label: string; count: number }>();
    for (const reference of group) {
      for (const trait of new Set(reference.traits.map((t) => t.trim()).filter(Boolean))) {
        const entry = counts.get(trait.toLowerCase()) ?? { label: trait, count: 0 };
        entry.count += 1;
        counts.set(trait.toLowerCase(), entry);
      }
    }
    const traits = [...counts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((t) => (t.count > 1 ? `${t.label} (em ${t.count} de ${group.length})` : t.label));
    return [{ intent, count: group.length, traits, styles: reinforcedStyles(group) }];
  });
  const likes = new Map<ReferenceLike, number>();
  for (const reference of references) {
    for (const like of new Set(reference.liked)) {
      if ((REFERENCE_LIKES as readonly string[]).includes(like)) likes.set(like as ReferenceLike, (likes.get(like as ReferenceLike) ?? 0) + 1);
    }
  }
  const liked = [...likes.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([like, count]) => `${REFERENCE_LIKE_LABELS[like].toLowerCase()} (${count})`);
  return { total: references.length, groups, liked };
}

/** Peso máximo das referências sobre o DNA e quanto cada referência acrescenta. */
export const REFERENCE_BLEND = { perReference: 0.1, max: 0.4 } as const;

/**
 * Aproxima as afinidades do DNA da média das referências. Cada referência
 * puxa 10%, até 40%: o questionário continua sendo a base, e uma foto só não
 * muda a direção. Vale só para o pedido de look; o DNA gravado não muda.
 */
export function blendWithReferences(base: Affinities, references: { style_affinities: Affinities }[]): Affinities {
  if (references.length === 0) return base;
  const weight = Math.min(REFERENCE_BLEND.max, references.length * REFERENCE_BLEND.perReference);
  const blended: Affinities = {};
  for (const style of STYLES) {
    const mean = references.reduce((sum, r) => sum + (r.style_affinities[style] ?? 0), 0) / references.length;
    const value = (base[style] ?? 0) * (1 - weight) + mean * weight;
    if (value > 0) blended[style] = Math.round(value * 1000) / 1000;
  }
  return blended;
}

export const NAME_MAX_LENGTH = 40;

/** Limpa o nome digitado: espaços nas pontas e no meio, tamanho máximo. */
export function normalizeName(raw: string | null | undefined): string | null {
  const name = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX_LENGTH).trim();
  return name.length > 0 ? name : null;
}

/** Primeiro nome para a saudação; acima de 16 caracteres, corta com reticências. */
export function greetingName(name: string | null | undefined): string | null {
  const first = normalizeName(name)?.split(" ")[0];
  if (!first) return null;
  return first.length > 16 ? `${first.slice(0, 15)}…` : first;
}
