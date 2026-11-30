import type { GenerateLooksRequest, WardrobeItem } from "@vesto/domain";
import type { AiClassification, AiLooks } from "./schemas.ts";

export type TokenUsage = { inputTokens: number; outputTokens: number };

export type AiCallMeta = {
  /** Modelo que de fato respondeu (pode ser o de fallback). */
  model: string | null;
  usage: TokenUsage;
};

export type ImageMediaType = "image/jpeg" | "image/png" | "image/webp";

export type ClassifyInput = {
  imageBase64: string;
  mediaType: ImageMediaType;
  /** Nome original do arquivo. Só o provedor fake usa. */
  filename?: string;
};

export type Candidate = WardrobeItem & {
  /** Referência curta (p1, p2...) usada no prompt no lugar do UUID. */
  ref: string;
};

export type ProposeLooksInput = {
  request: GenerateLooksRequest;
  candidates: Candidate[];
  /** Ref da peça obrigatória, quando houver. */
  requiredRef?: string;
  /** Problemas da tentativa anterior, para o modelo corrigir. */
  feedback?: string[];
};

export interface AiProvider {
  readonly name: "anthropic" | "fake";
  classifyItem(input: ClassifyInput): Promise<AiCallMeta & { output: AiClassification }>;
  proposeLooks(input: ProposeLooksInput): Promise<AiCallMeta & { output: AiLooks }>;
}

export type AiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH"
  | "AI_RATE_LIMITED"
  | "AI_REFUSED"
  | "AI_TRUNCATED"
  | "AI_INVALID_OUTPUT"
  | "AI_UPSTREAM"
  | "NO_VALID_OUTFIT";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AiError";
  }
}
