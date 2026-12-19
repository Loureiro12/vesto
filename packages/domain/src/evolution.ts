import type { ItemAttributes, WardrobeItem } from "./contracts.ts";
import { topStyles } from "./dna.ts";
import type { Affinities } from "./onboarding.ts";
import { COVERAGE_GOOD, type CoverageCategory } from "./style-gap.ts";

// Plano de evolução (tela 25): o que a pessoa pode fazer para chegar à faixa
// "Alinhado". Cada ação traz o ganho em pontos, simulado com a mesma conta do
// Style Gap. HEURÍSTICAS DA POC: o handoff não define estas regras.

/** A partir daqui o guarda-roupa está na faixa "Alinhado" (mesmo corte de computeStyleGap). */
export const ALIGNED_FROM = 75;
/** Janela do indicador "Na prática". */
export const PRACTICE_DAYS = 30;
/** Abaixo disto a peça puxa o alinhamento para baixo. */
const DRAG_BELOW = 0.35;
const MAX_DRAG_ITEMS = 3;
/** Alinhamento suposto para a "peça que falta": boa, mas não perfeita. */
const NEW_PIECE_ALIGNMENT = 0.9;

type Styled = Pick<ItemAttributes, "styleAffinities">;

/** Encaixe de uma peça nos estilos desejados, de 0 a 1 (a parcela A_i do Style Gap). */
export function itemAlignment(item: Styled, desired: Affinities | null): number | null {
  const targets = desired ? topStyles(desired) : [];
  if (targets.length === 0) return null;
  const top = desired![targets[0]!]!;
  return Math.max(...targets.map((s) => (desired![s]! / top) * (item.styleAffinities[s] ?? 0)));
}

export type EvolutionAction =
  /** Peça alinhada que nunca entrou num look usado. Sobe o "Na prática". */
  | { kind: "WEAR_ITEM"; itemId: string; name: string }
  /** Desejo já analisado que, comprado, sobe o alinhamento. */
  | { kind: "BUY_WISH"; wishId: string; name: string; gain: number; result: number }
  /** Categoria em que uma peça nova e alinhada rende mais. */
  | { kind: "MISSING_PIECE"; category: CoverageCategory; gain: number; result: number }
  /** Peças pouco alinhadas que podem ser arquivadas sem prejudicar a cobertura. */
  | { kind: "ARCHIVE_ITEMS"; items: { id: string; name: string }[]; gain: number; result: number };

export type EvolutionPlan = {
  /** Alinhamento dos looks usados na janela, 0 a 100; null sem looks usados. */
  practice: number | null;
  practiceLooks: number;
  /** Pontos que faltam para a faixa "Alinhado"; 0 se já chegou, null sem alinhamento. */
  toAligned: number | null;
  actions: EvolutionAction[];
};

export type WornLook = { wornAt: string; itemIds: string[] };
export type WishCandidate = { id: string; name: string; attributes: Styled };

export function evolutionPlan(
  items: WardrobeItem[],
  desired: Affinities | null,
  wornLooks: WornLook[],
  wishes: WishCandidate[],
  now: Date = new Date(),
): EvolutionPlan {
  const active = items.filter((i) => i.availability !== "ARCHIVED");
  const scored = active.map((item) => ({ item, value: itemAlignment(item, desired) }));
  if (scored.length === 0 || scored.some((s) => s.value === null)) {
    return { practice: null, practiceLooks: 0, toAligned: null, actions: [] };
  }
  const values = scored as { item: WardrobeItem; value: number }[];
  const sum = values.reduce((acc, s) => acc + s.value, 0);
  const score = (total: number, count: number) => Math.round((100 * total) / count);
  const current = score(sum, values.length);

  // Na prática: média do encaixe das peças dos looks usados na janela. Peças
  // arquivadas depois do uso contam: a pessoa as vestiu.
  const byId = new Map(items.map((i) => [i.id, i]));
  const since = now.getTime() - PRACTICE_DAYS * 24 * 60 * 60 * 1000;
  const recent = wornLooks.filter((l) => new Date(l.wornAt).getTime() >= since);
  const wornValues = recent.flatMap((l) => l.itemIds.flatMap((id) => {
    const item = byId.get(id);
    return item ? [itemAlignment(item, desired)!] : [];
  }));
  const practice = wornValues.length > 0 ? score(wornValues.reduce((a, b) => a + b, 0), wornValues.length) : null;

  const actions: EvolutionAction[] = [];

  const wornEver = new Set(wornLooks.flatMap((l) => l.itemIds));
  const toWear = values
    .filter((s) => s.item.availability === "AVAILABLE" && !wornEver.has(s.item.id) && s.value >= 0.5)
    .sort((a, b) => b.value - a.value)[0];
  if (toWear) actions.push({ kind: "WEAR_ITEM", itemId: toWear.item.id, name: toWear.item.name });

  const bestWish = wishes
    .map((wish) => ({ wish, result: score(sum + itemAlignment(wish.attributes, desired)!, values.length + 1) }))
    .sort((a, b) => b.result - a.result)[0];
  if (bestWish && bestWish.result > current) {
    actions.push({ kind: "BUY_WISH", wishId: bestWish.wish.id, name: bestWish.wish.name, gain: bestWish.result - current, result: bestWish.result });
  }

  // Peça que falta: a categoria com cobertura limitada e, entre elas (ou entre
  // todas, se a cobertura está boa), a de menor alinhamento médio.
  const categories = (Object.keys(COVERAGE_GOOD) as CoverageCategory[]).map((category) => {
    const own = values.filter((s) => s.item.category === category);
    const available = own.filter((s) => s.item.availability === "AVAILABLE").length;
    const average = own.length > 0 ? own.reduce((acc, s) => acc + s.value, 0) / own.length : 0;
    return { category, limited: available < COVERAGE_GOOD[category], average, available };
  });
  const missing = [...categories].sort((a, b) => Number(b.limited) - Number(a.limited) || a.average - b.average)[0]!;
  const withNew = score(sum + NEW_PIECE_ALIGNMENT, values.length + 1);
  if (withNew > current && (missing.limited || missing.average < NEW_PIECE_ALIGNMENT)) {
    actions.push({ kind: "MISSING_PIECE", category: missing.category, gain: withNew - current, result: withNew });
  }

  // Peças que afastam: as menos alinhadas, sem deixar uma categoria abaixo do
  // mínimo para montar looks.
  const left = new Map(categories.map((c) => [c.category as string, c.available]));
  const drag: { item: WardrobeItem; value: number }[] = [];
  for (const s of [...values].sort((a, b) => a.value - b.value)) {
    if (drag.length === MAX_DRAG_ITEMS || s.value >= DRAG_BELOW) break;
    const minimum = COVERAGE_GOOD[s.item.category as CoverageCategory];
    if (minimum !== undefined && s.item.availability === "AVAILABLE") {
      const remaining = left.get(s.item.category) ?? 0;
      if (remaining <= minimum) continue;
      left.set(s.item.category, remaining - 1);
    }
    drag.push(s);
  }
  if (drag.length > 0 && drag.length < values.length) {
    const without = score(sum - drag.reduce((acc, s) => acc + s.value, 0), values.length - drag.length);
    if (without > current) {
      actions.push({ kind: "ARCHIVE_ITEMS", items: drag.map((s) => ({ id: s.item.id, name: s.item.name })), gain: without - current, result: without });
    }
  }

  return { practice, practiceLooks: recent.length, toAligned: Math.max(0, ALIGNED_FROM - current), actions };
}
