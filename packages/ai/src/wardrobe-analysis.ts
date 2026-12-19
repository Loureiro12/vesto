import {
  ANALYSIS_LIMITS,
  computeStyleGap,
  computeWishFit,
  type StyleProfile,
  type WardrobeAnalysis,
  type WardrobeItem,
  type WardrobeSuggestion,
  type WishFitContext,
} from "@vesto/domain";
import type { AiProvider, Candidate, TokenUsage } from "./provider.ts";
import { normalizeClassification } from "./schemas.ts";

export type WardrobeReview = {
  analysis: WardrobeAnalysis;
  /** Peças ativas no momento da análise. */
  itemCount: number;
  model: string | null;
  usage: TokenUsage;
};

const text = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);
const list = (values: string[], max: number) => values.map((v) => text(v, 220)).filter(Boolean).slice(0, max);

/**
 * A IA faz o diagnóstico e propõe as próximas compras; o código mede cada
 * sugestão com as mesmas contas da lista de desejos e do Style Gap. Ficam de
 * fora as que repetem uma peça que ele já tem, as de cor que ele evita e as
 * que não combinam com nada do guarda-roupa.
 */
export async function reviewWardrobe(
  provider: AiProvider,
  input: {
    items: WardrobeItem[];
    context: WishFitContext;
    profile: StyleProfile | null;
    preferences: { avoidedColors: string[]; restrictions: string[] };
    wishNames: string[];
  },
): Promise<WardrobeReview> {
  const active = input.items.filter((i) => i.availability !== "ARCHIVED");
  const gap = computeStyleGap(active, input.context.desired);
  const candidates: Candidate[] = active.slice(-ANALYSIS_LIMITS.maxItems).map((item, index) => ({ ...item, ref: `p${index + 1}` }));

  const { output, model, usage } = await provider.analyzeWardrobe({
    items: candidates,
    profile: input.profile,
    preferences: input.preferences,
    alignment: gap.alignment,
    coverage: gap.coverage,
    wishNames: input.wishNames,
    maxSuggestions: ANALYSIS_LIMITS.maxSuggestions,
  });

  const suggestions: WardrobeSuggestion[] = [];
  const seen = new Set<string>();
  for (const proposed of output.suggestions) {
    const { description, reason, ...ficha } = proposed;
    let piece;
    try {
      const normalized = normalizeClassification({ ...ficha, usable: true, rejectionReason: "NONE", rejectionDetail: "" });
      if (!normalized.usable) continue;
      piece = normalized.attributes;
    } catch {
      continue;
    }
    if (piece.category === "FULL_BODY") continue;
    const key = `${piece.subcategory}:${piece.colorPrimary.family}`;
    if (seen.has(key)) continue;
    const fit = computeWishFit(piece, active, input.context);
    if (fit.similar.length > 0 || fit.avoidedColor || (fit.pairTotal > 0 && fit.pairCount === 0)) continue;
    seen.add(key);

    const result = gap.alignment === null ? null : computeStyleGap([...active, { ...piece, id: "suggestion", availability: "AVAILABLE" }], input.context.desired).alignment;
    suggestions.push({
      name: piece.name || "Peça sugerida",
      category: piece.category,
      description: text(description, 200) || piece.name,
      reason: text(reason, 400),
      pairCount: fit.pairCount,
      gain: result === null || gap.alignment === null ? null : result - gap.alignment,
      result,
    });
    if (suggestions.length >= ANALYSIS_LIMITS.maxSuggestions) break;
  }

  return {
    analysis: {
      headline: text(output.headline, 140) || "Análise do guarda-roupa",
      strengths: list(output.strengths, 3),
      gaps: list(output.gaps, 3),
      suggestions,
    },
    itemCount: active.length,
    model,
    usage,
  };
}
