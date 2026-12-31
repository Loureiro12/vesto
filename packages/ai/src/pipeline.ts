import {
  LIMITS,
  outfitSignature,
  validateOutfit,
  type GenerateLooksRequest,
  type LookContext,
  type Outfit,
  type WardrobeItem,
} from "@vesto/domain";
import { AiError, type AiProvider, type Candidate, type ClassifyInput, type TokenUsage } from "./provider.ts";
import { normalizeClassification, type AiClassification, type AiLooks, type NormalizedClassification } from "./schemas.ts";

export type ClassificationOutcome = {
  result: NormalizedClassification;
  raw: AiClassification;
  model: string | null;
  usage: TokenUsage;
};

export async function classifyItem(provider: AiProvider, input: ClassifyInput): Promise<ClassificationOutcome> {
  const { output, model, usage } = await provider.classifyItem(input);
  return { result: normalizeClassification(output), raw: output, model, usage };
}

export type BuildLooksResult = {
  outfits: Outfit[];
  limitations: string[];
  model: string | null;
  usage: TokenUsage;
  attempts: number;
};

const MAX_ATTEMPTS = 2;

function checkOutfits(
  proposed: AiLooks["outfits"],
  candidates: Candidate[],
  requiredItemId: string | undefined,
): { valid: Outfit[]; problems: string[] } {
  const idByRef = new Map(candidates.map((c) => [c.ref, c.id]));
  const refById = new Map(candidates.map((c) => [c.id, c.ref]));
  const byId = new Map<string, WardrobeItem>(candidates.map((c) => [c.id, c]));

  const valid: Outfit[] = [];
  const problems: string[] = [];
  const types = new Set<string>();
  const signatures = new Set<string>();

  for (const p of proposed) {
    const outfit: Outfit = {
      type: p.type,
      name: p.name.trim().slice(0, 60) || "Look",
      // Ref desconhecida segue adiante como está, para a validação apontar.
      items: p.items.map((i) => ({ itemId: idByRef.get(i.ref.trim()) ?? i.ref, slot: i.slot })),
      explanation: p.explanation.trim(),
      stylingTips: p.stylingTips.map((t) => t.trim()).filter(Boolean),
    };
    const issues = validateOutfit(outfit, byId, requiredItemId);
    if (!outfit.explanation) issues.push({ code: "EMPTY_TEXT", message: "A explicação veio vazia." });
    if (types.has(outfit.type)) issues.push({ code: "DUPLICATE_TYPE", message: `O tipo ${outfit.type} foi usado mais de uma vez.` });
    const signature = outfitSignature(outfit);
    if (signatures.has(signature)) issues.push({ code: "DUPLICATE_OUTFIT", message: "Mesmo conjunto de peças de outro look." });

    if (issues.length > 0) {
      // O modelo conhece as peças pela ref, não pelo UUID.
      const text = issues
        .map((i) => i.message.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => refById.get(id) ?? id))
        .join(" ");
      problems.push(`Look ${outfit.type} "${outfit.name}": ${text}`);
      continue;
    }
    types.add(outfit.type);
    signatures.add(signature);
    valid.push(outfit);
  }
  return { valid: valid.slice(0, LIMITS.maxOutfitsPerGeneration), problems };
}

/**
 * O Claude escolhe as combinações e explica; este código valida IDs e
 * composição. Looks inválidos são descartados. Se nenhum sobrar, o modelo
 * recebe os motivos e tenta mais uma vez.
 */
export async function buildLooks(
  provider: AiProvider,
  request: GenerateLooksRequest,
  items: WardrobeItem[],
  context?: LookContext,
  /** Ids das peças do catálogo, quando o look é uma sugestão com peças que faltam. */
  suggestedIds?: ReadonlySet<string>,
): Promise<BuildLooksResult> {
  const candidates: Candidate[] = items.map((item, index) => ({ ...item, ref: `p${index + 1}` }));
  const requiredRef = candidates.find((c) => c.id === request.requiredItemId)?.ref;
  const suggestedRefs = suggestedIds ? candidates.filter((c) => suggestedIds.has(c.id)).map((c) => c.ref) : undefined;
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let feedback: string[] | undefined;
  let model: string | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const response = await provider.proposeLooks({ request, candidates, requiredRef, suggestedRefs, feedback, context });
    model = response.model;
    usage.inputTokens += response.usage.inputTokens;
    usage.outputTokens += response.usage.outputTokens;

    const { valid, problems } = checkOutfits(response.output.outfits, candidates, request.requiredItemId);
    if (valid.length > 0) {
      const limitations = response.output.limitations.map((l) => l.trim()).filter(Boolean);
      return { outfits: valid, limitations, model, usage, attempts: attempt };
    }
    feedback = problems.length > 0 ? problems : ["Nenhum look foi devolvido."];
  }

  throw new AiError("NO_VALID_OUTFIT", `O modelo não devolveu um look válido: ${(feedback ?? []).join(" | ")}`);
}
