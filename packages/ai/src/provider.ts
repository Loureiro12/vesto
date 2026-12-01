import type { GenerateLooksRequest, LookContext, WardrobeItem } from "@vesto/domain";
import type { AiClassification, AiLooks, AiPhotoCheck, AiReference } from "./schemas.ts";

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
  /** Preferências do perfil e histórico de descartes. */
  context?: LookContext;
  /** Problemas da tentativa anterior, para o modelo corrigir. */
  feedback?: string[];
};

export interface AiProvider {
  readonly name: "anthropic" | "fake";
  classifyItem(input: ClassifyInput): Promise<AiCallMeta & { output: AiClassification }>;
  proposeLooks(input: ProposeLooksInput): Promise<AiCallMeta & { output: AiLooks }>;
  /** Confere se a foto serve para o provador (tela 29). */
  checkPersonPhoto(input: ClassifyInput): Promise<AiCallMeta & { output: AiPhotoCheck }>;
  /** Lê as roupas de uma imagem de referência (tela 34). */
  analyzeReference(input: ClassifyInput): Promise<AiCallMeta & { output: AiReference }>;
}

export type AiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH"
  | "AI_RATE_LIMITED"
  | "AI_REFUSED"
  | "AI_TRUNCATED"
  | "AI_INVALID_OUTPUT"
  | "AI_UPSTREAM"
  | "NO_VALID_OUTFIT"
  | "IMAGE_NOT_CONFIGURED"
  | "IMAGE_AUTH"
  | "IMAGE_RATE_LIMITED"
  | "IMAGE_REFUSED"
  | "IMAGE_UPSTREAM"
  | "CUTOUT_UPSTREAM";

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
