import type { Outfit, WardrobeItem } from "./contracts.ts";
import { LIMITS, REQUIRED_SLOTS } from "./taxonomy.ts";

export type CompositionIssue = { code: string; message: string };

/**
 * Regras de composição (seção 11): um TOP, um BOTTOM, um FOOTWEAR, até um
 * OUTERWEAR e até três acessórios de subcategorias distintas; sem duplicatas,
 * sem peça fora da lista de candidatas e com a peça obrigatória presente.
 */
export function validateOutfit(
  outfit: Outfit,
  candidatesById: ReadonlyMap<string, WardrobeItem>,
  requiredItemId?: string,
): CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  const seen = new Set<string>();
  const perSlot = new Map<string, WardrobeItem[]>();

  for (const { itemId, slot } of outfit.items) {
    const item = candidatesById.get(itemId);
    if (!item) {
      issues.push({ code: "UNKNOWN_ITEM", message: `Peça ${itemId} não está entre as candidatas.` });
      continue;
    }
    if (seen.has(itemId)) {
      issues.push({ code: "DUPLICATE_ITEM", message: `Peça ${itemId} aparece mais de uma vez.` });
      continue;
    }
    seen.add(itemId);
    if (item.category !== slot) {
      issues.push({
        code: "SLOT_MISMATCH",
        message: `Peça ${itemId} é ${item.category}, mas foi usada como ${slot}.`,
      });
      continue;
    }
    perSlot.set(slot, [...(perSlot.get(slot) ?? []), item]);
  }

  for (const slot of REQUIRED_SLOTS) {
    const count = perSlot.get(slot)?.length ?? 0;
    if (count !== 1) {
      issues.push({ code: "SLOT_COUNT", message: `O look precisa de exatamente um ${slot}; veio ${count}.` });
    }
  }
  if ((perSlot.get("OUTERWEAR")?.length ?? 0) > 1) {
    issues.push({ code: "SLOT_COUNT", message: "O look aceita no máximo um OUTERWEAR." });
  }
  const accessories = perSlot.get("ACCESSORY") ?? [];
  if (accessories.length > LIMITS.maxAccessoriesPerLook) {
    issues.push({
      code: "SLOT_COUNT",
      message: `O look aceita no máximo ${LIMITS.maxAccessoriesPerLook} acessórios.`,
    });
  }
  if (new Set(accessories.map((a) => a.subcategory)).size !== accessories.length) {
    issues.push({
      code: "ACCESSORY_SUBCATEGORY",
      message: "Os acessórios precisam ser de subcategorias distintas.",
    });
  }
  if (requiredItemId && !seen.has(requiredItemId)) {
    issues.push({ code: "REQUIRED_ITEM_MISSING", message: "A peça obrigatória não está no look." });
  }
  return issues;
}

/** Assinatura do conjunto de peças, para detectar alternativas repetidas. */
export function outfitSignature(outfit: Outfit): string {
  return outfit.items
    .map((i) => i.itemId)
    .sort()
    .join("|");
}
