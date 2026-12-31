import { z } from "zod";
import { selectCandidates } from "./candidates.ts";
import { CATALOG, catalogIdOf, catalogPiece, toCatalogItem, type CatalogPiece } from "./catalog.ts";
import type { GenerateLooksRequest, Outfit, WardrobeItem } from "./contracts.ts";
import { AVOID_COLORS } from "./onboarding.ts";
import { OUTFIT_TYPES, REQUIRED_SLOTS, SLOTS, type RequiredSlot, type Slot } from "./taxonomy.ts";
import { pairsWith } from "./wishlist.ts";

// Look com peça faltando: em vez de só avisar, o app completa a combinação com
// peças do catálogo, marcadas como sugestão. Fica gravado na tentativa
// (look_generations.suggestions), e não em looks: não é um look que a pessoa
// possa vestir, então não entra na biblioteca nem na evolução.

export const SuggestedItemSchema = z
  .object({
    slot: z.enum(SLOTS),
    /** Peça do guarda-roupa, ou null quando é sugestão. */
    itemId: z.string().nullable(),
    /** Peça do catálogo, ou null quando é do usuário. */
    catalogId: z.string().nullable(),
  })
  .refine((i) => (i.itemId === null) !== (i.catalogId === null), "informe itemId ou catalogId");
export type SuggestedItem = z.infer<typeof SuggestedItemSchema>;

export const SuggestedLookSchema = z.object({
  type: z.enum(OUTFIT_TYPES),
  name: z.string(),
  /** Vazio depois que a pessoa troca uma peça: o texto falava da anterior. */
  explanation: z.string(),
  items: z.array(SuggestedItemSchema),
});
export type SuggestedLook = z.infer<typeof SuggestedLookSchema>;

export const parseSuggestions = (value: unknown): SuggestedLook[] => {
  const parsed = z.array(SuggestedLookSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
};

/** Resposta de POST /functions/v1/suggest-looks. */
export type SuggestLooksResponse = {
  generationId: string;
  provider: string;
  /** Vazio quando já não falta peça. */
  looks: SuggestedLook[];
};

export type SuggestionPreferences = {
  /** Códigos de AVOID_COLORS e de RESTRICTIONS gravados no perfil. */
  avoidedColors: string[];
  restrictions: string[];
};
export const NO_PREFERENCES: SuggestionPreferences = { avoidedColors: [], restrictions: [] };

/**
 * Peças do catálogo que cabem no pedido, para as categorias que faltam. Cores
 * evitadas e restrições tiram peças enquanto sobrar opção na categoria.
 */
export function catalogFor(
  request: GenerateLooksRequest,
  categories: readonly RequiredSlot[],
  preferences: SuggestionPreferences = NO_PREFERENCES,
): CatalogPiece[] {
  const asked = { ...request, requiredItemId: undefined, relaxCategories: undefined };
  const fits = new Set(selectCandidates(CATALOG.map(toCatalogItem), asked).candidates.map((c) => catalogIdOf(c.id)));
  const avoided = preferences.avoidedColors.flatMap((code) => AVOID_COLORS.find((c) => c.code === code)?.family ?? []);
  const liked = ({ attributes: a }: CatalogPiece) =>
    !avoided.includes(a.colorPrimary.family) &&
    !(preferences.restrictions.includes("NO_PATTERNS") && a.pattern !== "SOLID") &&
    !(preferences.restrictions.includes("NO_DRESS_SHOES") && (a.subcategory === "OXFORD" || a.subcategory === "DERBY"));
  return categories.flatMap((category) => {
    const options = CATALOG.filter((p) => p.attributes.category === category && fits.has(p.id));
    const preferred = options.filter(liked);
    return preferred.length > 0 ? preferred : options;
  });
}

export function outfitToSuggestion(outfit: Outfit): SuggestedLook {
  return {
    type: outfit.type,
    name: outfit.name,
    explanation: outfit.explanation,
    items: outfit.items.map(({ itemId, slot }) => {
      const catalogId = catalogIdOf(itemId);
      return { slot, itemId: catalogId ? null : itemId, catalogId };
    }),
  };
}

/** Combinação montada por regra, para quando a IA não responde ou o limite do mês acabou. */
export function basicSuggestion(owned: WardrobeItem[], catalog: CatalogPiece[], request: GenerateLooksRequest): SuggestedLook | null {
  const styles = request.style ? [request.style] : request.profile.desired;
  const affinity = (i: WardrobeItem) => Math.max(...styles.map((s) => i.styleAffinities[s] ?? 0));
  const chosen: WardrobeItem[] = [];
  // As peças da pessoa entram primeiro; as sugeridas se ajustam a elas.
  const slots = [...REQUIRED_SLOTS].sort((a, b) => Number(owned.some((i) => i.category === b)) - Number(owned.some((i) => i.category === a)));
  for (const slot of slots) {
    const mine = owned.filter((i) => i.category === slot);
    const pool = mine.length > 0 ? mine : catalog.filter((p) => p.attributes.category === slot).map(toCatalogItem);
    const score = (i: WardrobeItem) =>
      (i.id === request.requiredItemId ? 100 : 0) + 2 * chosen.filter((c) => pairsWith(c, i)).length + affinity(i);
    const best = [...pool].sort((a, b) => score(b) - score(a))[0];
    if (!best) return null;
    chosen.push(best);
  }
  return outfitToSuggestion({
    type: "SAFE",
    name: "Combinação básica",
    explanation: "Peças fáceis de combinar, que cabem na ocasião e no clima.",
    stylingTips: [],
    items: REQUIRED_SLOTS.map((slot) => ({ slot, itemId: chosen.find((c) => c.category === slot)!.id })),
  });
}

/**
 * Atualiza a sugestão com o guarda-roupa de agora: quem cadastrou uma peça da
 * categoria que faltava vê a própria peça no lugar da sugerida, e uma peça que
 * saiu do guarda-roupa dá lugar a outra. Look que não fecha mais é descartado.
 */
export function refreshSuggestions(looks: SuggestedLook[], candidates: WardrobeItem[]): SuggestedLook[] {
  const available = new Set(candidates.map((c) => c.id));
  // As linhas vêm em ordem de cadastro: a última é a mais nova.
  const newest = (slot: Slot) => candidates.filter((c) => c.category === slot).at(-1)?.id;
  const refreshed = looks.flatMap((look) => {
    const items: SuggestedItem[] = [];
    for (const item of look.items) {
      if (item.itemId && available.has(item.itemId)) items.push(item);
      else {
        const mine = newest(item.slot);
        if (mine) items.push({ slot: item.slot, itemId: mine, catalogId: null });
        else if (item.catalogId && catalogPiece(item.catalogId)) items.push(item);
      }
    }
    if (REQUIRED_SLOTS.some((slot) => !items.some((i) => i.slot === slot))) return [];
    const changed = items.length !== look.items.length || items.some((i, n) => i !== look.items[n]);
    return [changed ? { ...look, items, explanation: "" } : look];
  });
  // Com a mesma peça entrando em todos, dois looks podem ficar iguais.
  const seen = new Set<string>();
  return refreshed.filter((look) => {
    const key = look.items.map((i) => i.itemId ?? i.catalogId).sort().join("|");
    return seen.has(key) ? false : Boolean(seen.add(key));
  });
}

/** "Trocar a sugestão": outra peça do catálogo no mesmo lugar. */
export function swapSuggestion(look: SuggestedLook, slot: Slot, catalogId: string): SuggestedLook {
  return { ...look, explanation: "", items: look.items.map((i) => (i.slot === slot ? { slot, itemId: null, catalogId } : i)) };
}
