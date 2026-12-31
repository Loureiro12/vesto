import { selectCandidates } from "./candidates.ts";
import { CATALOG, type CatalogPiece } from "./catalog.ts";
import type { GenerateLooksInput, WardrobeItem } from "./contracts.ts";
import { GenerateLooksRequestSchema } from "./contracts.ts";
import type { Affinities, Routine } from "./onboarding.ts";
import { REQUIRED_SLOTS, STYLES, type Climate, type Occasion, type Period, type RequiredSlot } from "./taxonomy.ts";

// Primeiro look de quem acabou de criar a conta: a pessoa marca na lista de
// peças básicas o que já tem, e o look sai em seguida, sem fotografar nada.

/** Categorias sem nenhuma peça: o que falta marcar para um look ser possível. */
export function slotsWithoutPieces(items: readonly { category: string | null }[]): RequiredSlot[] {
  return REQUIRED_SLOTS.filter((slot) => !items.some((i) => i.category === slot));
}

/** Peças da categoria, começando pelas mais próximas do estilo desejado. */
export function catalogByStyle(slot: RequiredSlot, desired: Affinities | null | undefined): CatalogPiece[] {
  const score = (p: CatalogPiece) => STYLES.reduce((sum, s) => sum + (desired?.[s] ?? 0) * (p.attributes.styleAffinities[s] ?? 0), 0);
  return CATALOG.filter((p) => p.attributes.category === slot)
    .map((piece, index) => ({ piece, index, score: score(piece) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ piece }) => piece);
}

/** Ocasião de cada rotina do onboarding. Academia fica de fora: não há ocasião de treino. */
const ROUTINE_OCCASION: Partial<Record<Routine, Occasion>> = {
  OFFICE: "WORK",
  HOME_OFFICE: "EVERYDAY",
  MEETINGS: "MEETING",
  COLLEGE: "EVERYDAY",
  DATES: "DATE",
  RESTAURANTS: "RESTAURANT",
  PARTIES: "PARTY",
  TRAVEL: "TRAVEL",
  OUTDOORS: "EVERYDAY",
};
const EVENING: readonly Occasion[] = ["DATE", "RESTAURANT", "PARTY"];

/**
 * Pedido do primeiro look. A ocasião é a primeira da rotina da pessoa que as
 * peças dela atendem; se nenhuma atende por inteiro, a que chega mais perto,
 * aceitando as peças que o clima ou a ocasião tirariam. Com uma peça de cada
 * categoria, o pedido nunca volta com peça faltando.
 */
export function firstLookRequest(
  items: readonly WardrobeItem[],
  routines: readonly string[],
  now: { climate: Climate; temperatureC?: number; period: Period },
): GenerateLooksInput {
  const occasions = [...new Set([...routines.flatMap((r) => ROUTINE_OCCASION[r as Routine] ?? []), "EVERYDAY" as const])];
  const options = occasions.map((occasion) => {
    const request = { ...now, occasion, period: EVENING.includes(occasion) ? ("NIGHT" as const) : now.period };
    const missing = selectCandidates([...items], GenerateLooksRequestSchema.parse(request)).missingCategories.map((m) => m.category);
    return { request, missing };
  });
  const best = options.reduce((a, b) => (b.missing.length < a.missing.length ? b : a));
  return best.missing.length > 0 ? { ...best.request, relaxCategories: best.missing } : best.request;
}

const FEMININE = new Set(["camiseta", "polo", "camisa", "calça", "bermuda", "bota", "sandália"]);

/** Nome curto da peça do catálogo, com o artigo: "Comece pela polo", "Fotografar minha polo". */
export function shortPiece(name: string): { noun: string; by: "pela" | "pelo"; my: "minha" | "meu" } {
  const noun = name.split(" ")[0]!.toLowerCase();
  return FEMININE.has(noun) ? { noun, by: "pela", my: "minha" } : { noun, by: "pelo", my: "meu" };
}
