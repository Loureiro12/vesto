import { formalityRange, type GenerateLooksRequest, type MissingCategory, type WardrobeItem } from "./contracts.ts";
import {
  CATEGORY_LABELS,
  CLIMATE_LABELS,
  OCCASION_LABELS,
  REQUIRED_SLOTS,
  type RequiredSlot,
} from "./taxonomy.ts";

export type ExclusionReason = "UNAVAILABLE" | "OCCASION" | "CLIMATE" | "FULL_BODY";

export type CandidateSelection = {
  candidates: WardrobeItem[];
  excluded: { item: WardrobeItem; reason: ExclusionReason }[];
  slotOptions: { category: RequiredSlot; options: number }[];
  missingCategories: MissingCategory[];
};

export class RequiredItemError extends Error {
  constructor(
    readonly code: "REQUIRED_ITEM_NOT_FOUND" | "REQUIRED_ITEM_UNAVAILABLE",
    message: string,
  ) {
    super(message);
    this.name = "RequiredItemError";
  }
}

function exclusionReason(item: WardrobeItem, request: GenerateLooksRequest): ExclusionReason | null {
  if (item.availability !== "AVAILABLE") return "UNAVAILABLE";
  // Conjuntos têm componentes vinculados e ainda não têm regra de composição.
  if (item.category === "FULL_BODY") return "FULL_BODY";
  if ((request.relaxCategories as readonly string[] | undefined)?.includes(item.category)) return null;
  const [min, max] = formalityRange(request);
  if (item.formalityMax < min || item.formalityMin > max) return "OCCASION";
  // Acessórios não dependem de clima.
  if (item.category !== "ACCESSORY" && !item.climates.includes(request.climate)) return "CLIMATE";
  return null;
}

function missingMessage(
  category: RequiredSlot,
  reason: MissingCategory["reason"],
  request: GenerateLooksRequest,
): string {
  const label = CATEGORY_LABELS[category].toLowerCase();
  const occasion = OCCASION_LABELS[request.occasion].toLowerCase();
  switch (reason) {
    case "NONE_OWNED":
      return `Você ainda não cadastrou nenhuma peça de ${label}.`;
    case "UNAVAILABLE":
      return `Suas peças de ${label} estão marcadas como indisponíveis.`;
    case "OCCASION":
      return `Nenhuma peça de ${label} disponível tem a formalidade pedida para ${occasion}.`;
    case "CLIMATE":
      return `Nenhuma peça de ${label} disponível serve para clima ${CLIMATE_LABELS[request.climate].toLowerCase()}.`;
  }
}

/**
 * Filtro determinístico que roda antes do Claude: só passam peças do usuário
 * que estão disponíveis e cabem na ocasião e no clima. A peça obrigatória
 * entra sempre, desde que esteja disponível.
 */
export function selectCandidates(
  items: WardrobeItem[],
  request: GenerateLooksRequest,
): CandidateSelection {
  const required = request.requiredItemId
    ? items.find((i) => i.id === request.requiredItemId)
    : undefined;
  if (request.requiredItemId) {
    if (!required) {
      throw new RequiredItemError(
        "REQUIRED_ITEM_NOT_FOUND",
        "A peça obrigatória não existe no seu guarda-roupa.",
      );
    }
    if (required.availability !== "AVAILABLE" || required.category === "FULL_BODY") {
      throw new RequiredItemError(
        "REQUIRED_ITEM_UNAVAILABLE",
        "A peça obrigatória não está disponível para looks.",
      );
    }
  }

  const candidates: WardrobeItem[] = [];
  const excluded: CandidateSelection["excluded"] = [];
  for (const item of items) {
    const reason = item.id === required?.id ? null : exclusionReason(item, request);
    if (reason) excluded.push({ item, reason });
    else candidates.push(item);
  }

  const slotOptions = REQUIRED_SLOTS.map((category) => ({
    category,
    options: candidates.filter((c) => c.category === category).length,
  }));

  const missingCategories: MissingCategory[] = [];
  for (const { category, options } of slotOptions) {
    if (options > 0) continue;
    const out = excluded.filter((e) => e.item.category === category);
    let reason: MissingCategory["reason"] = "NONE_OWNED";
    if (out.length > 0) {
      // Motivo mais acionável primeiro: liberar uma peça resolve na hora.
      const order = ["UNAVAILABLE", "OCCASION", "CLIMATE"] as const;
      reason = order.find((r) => out.some((e) => e.reason === r)) ?? "OCCASION";
    }
    missingCategories.push({
      category,
      owned: out.length,
      reason,
      message: missingMessage(category, reason, request),
    });
  }

  return { candidates, excluded, slotOptions, missingCategories };
}
