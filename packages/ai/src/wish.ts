import {
  WISH_ITEM_ID,
  WISH_LIMITS,
  WISH_REF,
  computeWishFit,
  outfitSignature,
  validateOutfit,
  wishCandidates,
  type ItemAttributes,
  type StyleProfile,
  type WardrobeItem,
  type WishAnalysis,
  type WishFit,
  type WishFitContext,
  type WishOutfit,
  type WishVerdict,
} from "@vesto/domain";
import type { AiProvider, Candidate, DescribeWishInput, TokenUsage } from "./provider.ts";
import { normalizeClassification, type AiWishItem, type NormalizedClassification } from "./schemas.ts";

export type WishReading = {
  result: NormalizedClassification;
  searchQuery: string;
  raw: AiWishItem;
  model: string | null;
  usage: TokenUsage;
};

/** Lê a peça desejada e aplica os mesmos limites do cadastro de peças. */
export async function readWish(provider: AiProvider, input: DescribeWishInput): Promise<WishReading> {
  const { output, model, usage } = await provider.describeWish(input);
  return {
    result: normalizeClassification(output),
    searchQuery: output.searchQuery.replace(/\s+/g, " ").trim().slice(0, 120),
    raw: output,
    model,
    usage,
  };
}

export type WishAssessment = {
  fit: WishFit;
  verdict: WishVerdict;
  analysis: Omit<WishAnalysis, "searchQuery">;
  model: string | null;
  usage: TokenUsage;
};

const text = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);
const list = (values: string[], max: number) => values.map((v) => text(v, 220)).filter(Boolean).slice(0, max);

/**
 * O código mede (computeWishFit), a IA dá o parecer e propõe as combinações,
 * e o código confere cada combinação: só passam as que usam a peça desejada,
 * peças que existem na lista e a composição de um look.
 */
export async function assessWish(
  provider: AiProvider,
  input: {
    wish: ItemAttributes;
    items: WardrobeItem[];
    context: WishFitContext;
    profile: StyleProfile | null;
    preferences: { avoidedColors: string[]; restrictions: string[] };
  },
): Promise<WishAssessment> {
  const { wish, items } = input;
  const fit = computeWishFit(wish, items, input.context);
  const candidates: Candidate[] = wishCandidates(wish, items).map((item, index) => ({ ...item, ref: `p${index + 1}` }));
  const { output, model, usage } = await provider.assessWish({
    wish,
    fit,
    candidates,
    profile: input.profile,
    preferences: input.preferences,
    similarNames: fit.similar.map((s) => s.name),
  });

  const idByRef = new Map<string, string>([[WISH_REF, WISH_ITEM_ID], ...candidates.map((c) => [c.ref, c.id] as [string, string])]);
  const byId = new Map<string, WardrobeItem>(candidates.map((c) => [c.id, c]));
  byId.set(WISH_ITEM_ID, { ...wish, id: WISH_ITEM_ID, availability: "AVAILABLE" });

  const outfits: WishOutfit[] = [];
  const signatures = new Set<string>();
  for (const proposed of output.outfits) {
    const outfit = {
      type: "SAFE" as const,
      name: text(proposed.name, 60) || "Combinação",
      items: proposed.items.map((i) => ({ itemId: idByRef.get(i.ref.trim()) ?? i.ref, slot: i.slot })),
      explanation: text(proposed.explanation, 400),
      stylingTips: [],
    };
    if (validateOutfit(outfit, byId, WISH_ITEM_ID).length > 0) continue;
    const signature = outfitSignature(outfit);
    if (signatures.has(signature)) continue;
    signatures.add(signature);
    outfits.push({ name: outfit.name, items: outfit.items, explanation: outfit.explanation });
    if (outfits.length >= WISH_LIMITS.maxOutfits) break;
  }

  return {
    fit,
    verdict: output.verdict,
    analysis: {
      headline: text(output.headline, 120) || "Parecer",
      summary: text(output.summary, 600),
      reasons: list(output.reasons, 4),
      cautions: list(output.cautions, 3),
      outfits,
    },
    model,
    usage,
  };
}
