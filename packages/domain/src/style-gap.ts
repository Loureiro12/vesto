import type { WardrobeItem } from "./contracts.ts";
import { topStyles } from "./dna.ts";
import type { Affinities } from "./onboarding.ts";
import { LIMITS, STYLES, type Category, type Style } from "./taxonomy.ts";

// Style Gap (tela 25). O handoff define Alinhamento = 100 x média de A_i, com
// A_i = soma de D_s x P_i,s, e registra que essa soma nunca chega perto de 100
// para quem deseja mais de um estilo. Aqui A_i é o melhor encaixe da peça em
// um dos estilos desejados: A_i = max_s (w_s x P_i,s), com w_s = D_s / max(D).
// Uma peça totalmente alinhada ao estilo principal vale 1. É a resolução
// adotada na POC para a pendência "Fórmula do Style Gap" (seção 16).

export type GapBand = "ALIGNED" | "OPPORTUNITIES" | "DISTANT";
export const GAP_BAND_LABELS: Record<GapBand, string> = {
  ALIGNED: "Alinhado",
  OPPORTUNITIES: "Há oportunidades",
  DISTANT: "Distante do objetivo",
};

export type CoverageCategory = Extract<Category, "TOP" | "BOTTOM" | "FOOTWEAR" | "OUTERWEAR">;

/**
 * Mínimo de peças disponíveis para a cobertura ser "Boa". HEURÍSTICA DA POC:
 * o handoff deixa o critério a definir.
 */
export const COVERAGE_GOOD: Record<CoverageCategory, number> = { TOP: 4, BOTTOM: 3, FOOTWEAR: 3, OUTERWEAR: 2 };

export type StyleGap = {
  /** 0 a 100, ou null sem peças ou sem estilo desejado. */
  alignment: number | null;
  band: GapBand | null;
  targetStyle: Style | null;
  /** Menos de oito peças confirmadas: "Diagnóstico preliminar". */
  preliminary: boolean;
  itemCount: number;
  /** Participação de cada estilo no inventário, pela afinidade dominante da peça. */
  inventory: { style: Style; share: number }[];
  coverage: { category: CoverageCategory; count: number; good: boolean }[];
};

function dominantStyle(item: WardrobeItem): Style | null {
  let best: Style | null = null;
  for (const style of STYLES) {
    const value = item.styleAffinities[style] ?? 0;
    if (value > 0 && (best === null || value > (item.styleAffinities[best] ?? 0))) best = style;
  }
  return best;
}

export function computeStyleGap(items: WardrobeItem[], desired: Affinities | null): StyleGap {
  const active = items.filter((i) => i.availability !== "ARCHIVED");
  const targets = desired ? topStyles(desired) : [];
  const top = targets[0] ? desired![targets[0]]! : 0;

  let alignment: number | null = null;
  if (active.length > 0 && targets.length > 0) {
    const sum = active.reduce(
      (acc, item) => acc + Math.max(...targets.map((s) => (desired![s]! / top) * (item.styleAffinities[s] ?? 0))),
      0,
    );
    alignment = Math.round((100 * sum) / active.length);
  }

  const counts = new Map<Style, number>();
  for (const item of active) {
    const style = dominantStyle(item);
    if (style) counts.set(style, (counts.get(style) ?? 0) + 1);
  }
  const classified = [...counts.values()].reduce((a, b) => a + b, 0);
  const inventory = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([style, count]) => ({ style, share: Math.round((100 * count) / classified) }));

  const coverage = (Object.keys(COVERAGE_GOOD) as CoverageCategory[]).map((category) => {
    const count = active.filter((i) => i.category === category && i.availability === "AVAILABLE").length;
    return { category, count, good: count >= COVERAGE_GOOD[category] };
  });

  return {
    alignment,
    band: alignment === null ? null : alignment >= 75 ? "ALIGNED" : alignment >= 50 ? "OPPORTUNITIES" : "DISTANT",
    targetStyle: targets[0] ?? null,
    preliminary: active.length < LIMITS.activationItems,
    itemCount: active.length,
    inventory,
    coverage,
  };
}
