import { QUIZ_CATALOG } from "./quiz-catalog.ts";
import {
  DECLARED_STYLE_MAP,
  GOAL_STYLES,
  type Affinities,
  type DeclaredStyle,
  type Goal,
  type QuizAnswer,
  type QuizResponse,
} from "./onboarding.ts";
import type { StyleProfile } from "./contracts.ts";
import { STYLES, type Style } from "./taxonomy.ts";

// DNA de estilo (telas 06 e 08): pontuação do teste visual e composição com o
// estilo declarado e o objetivo. Tudo determinístico e calculado no aparelho,
// porque o diagnóstico aparece antes de a conta existir.

export type QuizPiece = { shape: string; color: string };
export type QuizImage = {
  id: string;
  style: Style;
  caption: string;
  top: QuizPiece;
  bottom: QuizPiece;
  shoe: QuizPiece;
  outer?: QuizPiece;
};

/** Banco de 54 imagens, seis por estilo. */
export const QUIZ_IMAGES = QUIZ_CATALOG as QuizImage[];
const IMAGE_BY_ID = new Map(QUIZ_IMAGES.map((image) => [image.id, image]));

export const QUIZ_BASE_COUNT = 18;
export const QUIZ_MAX_EXTRAS = 6;

/** Pontos por resposta: [estilo atual, estilo desejado] (tela 06 do handoff). */
export const QUIZ_SCORES: Record<QuizAnswer, { current: number; desired: number }> = {
  WEAR: { current: 3, desired: 2 },
  WANT: { current: 0, desired: 3 },
  NICE: { current: 0, desired: 0 },
  NOT_ME: { current: -2, desired: -2 },
  UNSURE: { current: 0, desired: 0 },
};

/** Gerador pseudoaleatório pequeno e determinístico (mulberry32). */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** 18 imagens balanceadas: duas por estilo, em ordem embaralhada. */
export function pickQuizImages(seed: number): QuizImage[] {
  const random = rng(seed);
  const picked = STYLES.flatMap((style) =>
    shuffle(QUIZ_IMAGES.filter((image) => image.style === style), random).slice(0, 2),
  );
  return shuffle(picked, random);
}

type Totals = Record<Style, { current: number; desired: number; shown: number }>;

function totals(responses: QuizResponse[]): Totals {
  const result = Object.fromEntries(STYLES.map((s) => [s, { current: 0, desired: 0, shown: 0 }])) as Totals;
  for (const { imageId, answer } of responses) {
    const image = IMAGE_BY_ID.get(imageId);
    if (!image) continue;
    const bucket = result[image.style];
    bucket.current += QUIZ_SCORES[answer].current;
    bucket.desired += QUIZ_SCORES[answer].desired;
    bucket.shown += 1;
  }
  return result;
}

/**
 * A evidência é insuficiente quando nenhuma imagem recebeu resposta positiva ou
 * quando os dois estilos desejados mais fortes empatam. HEURÍSTICA DA POC.
 */
function isInconclusive(t: Totals): boolean {
  const ranked = STYLES.map((s) => t[s].desired).sort((a, b) => b - a);
  return ranked[0]! <= 0 || ranked[0] === ranked[1];
}

/**
 * Até seis imagens extras, só quando a primeira rodada não bastou: duas de
 * cada um dos três estilos mais votados, entre as que ainda não apareceram.
 */
export function pickExtraImages(responses: QuizResponse[], seed: number): QuizImage[] {
  const t = totals(responses);
  if (!isInconclusive(t)) return [];
  const seen = new Set(responses.map((r) => r.imageId));
  const random = rng(seed + 1);
  const top = [...STYLES].sort((a, b) => t[b].desired - t[a].desired).slice(0, 3);
  return top
    .flatMap((style) =>
      shuffle(QUIZ_IMAGES.filter((image) => image.style === style && !seen.has(image.id)), random).slice(0, 2),
    )
    .slice(0, QUIZ_MAX_EXTRAS);
}

export type StyleDna = {
  current: Affinities;
  desired: Affinities;
  primaryCurrent: Style | null;
  primaryDesired: Style | null;
  /** false quando o teste não deu evidência suficiente (diagnóstico inconclusivo). */
  conclusive: boolean;
};

const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;

function argmax(affinities: Affinities): Style | null {
  let best: Style | null = null;
  for (const style of STYLES) {
    const value = affinities[style] ?? 0;
    if (value > 0 && (best === null || value > (affinities[best] ?? 0))) best = style;
  }
  return best;
}

/**
 * Pesos iniciais do handoff: teste visual 70%, estilo declarado 20%, objetivo
 * 10%. O estilo declarado descreve o presente e o objetivo descreve o futuro,
 * então cada um entra só na afinidade correspondente, e o peso que sobra é
 * redistribuído (0,7 + 0,2 no atual; 0,7 + 0,1 no desejado).
 */
export function computeDna(input: { goal: Goal; declaredStyle: DeclaredStyle; quiz: QuizResponse[] }): StyleDna {
  const t = totals(input.quiz);
  const declared = DECLARED_STYLE_MAP[input.declaredStyle];
  const goalStyles = GOAL_STYLES[input.goal];
  const current: Affinities = {};
  const desired: Affinities = {};
  for (const style of STYLES) {
    const max = Math.max(1, t[style].shown) * 3;
    const quizCurrent = Math.max(0, t[style].current) / max;
    const quizDesired = Math.max(0, t[style].desired) / max;
    current[style] = round((0.7 * quizCurrent + 0.2 * (declared === style ? 1 : 0)) / 0.9);
    desired[style] = round((0.7 * quizDesired + 0.1 * (goalStyles.includes(style) ? 1 : 0)) / 0.8);
  }
  const conclusive = !isInconclusive(t);
  return {
    current,
    desired,
    primaryCurrent: argmax(current),
    primaryDesired: conclusive ? argmax(desired) : null,
    conclusive,
  };
}

/** Estilos com pelo menos 60% da afinidade do primeiro, no máximo `limit`. */
export function topStyles(affinities: Affinities, limit = 2): Style[] {
  const ranked = STYLES.filter((s) => (affinities[s] ?? 0) > 0).sort((a, b) => affinities[b]! - affinities[a]!);
  const best = ranked[0] ? affinities[ranked[0]]! : 0;
  return ranked.filter((s) => affinities[s]! >= best * 0.6).slice(0, limit);
}

/** Perfil enviado ao motor de looks. Sem DNA, vale o padrão da POC. */
export function styleProfileFromDna(dna: Pick<StyleDna, "current" | "desired"> | null, fallback: StyleProfile): StyleProfile {
  if (!dna) return fallback;
  const current = topStyles(dna.current);
  const desired = topStyles(dna.desired);
  return {
    current: current.length > 0 ? current : fallback.current,
    desired: desired.length > 0 ? desired : fallback.desired,
  };
}

export const STYLE_DESCRIPTIONS: Record<Style, string> = {
  CASUAL: "Peças simples e confortáveis, que funcionam todo dia sem esforço.",
  SMART_CASUAL: "Peças limpas, cores neutras e um toque mais arrumado no dia a dia.",
  STREETWEAR: "Modelagens amplas, tênis em destaque e referências urbanas.",
  MINIMALIST: "Poucas cores, linhas limpas e nada sobrando.",
  OLD_MONEY: "Tecidos naturais, tons clássicos e elegância discreta.",
  CLASSIC_FORMAL: "Alfaiataria, camisa e sapato: o guarda-roupa social tradicional.",
  SPORTY: "Conforto de treino e tecidos técnicos no dia a dia.",
  CONTEMPORARY: "Proporções atuais e combinações menos óbvias.",
  WORKWEAR: "Peças resistentes, tons terrosos e inspiração utilitária.",
};
