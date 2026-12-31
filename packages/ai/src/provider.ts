import type { GenerateLooksRequest, ItemAttributes, LookContext, StoreOffer, StyleProfile, WardrobeItem, WishFit } from "@vesto/domain";
import type { AiClassification, AiLooks, AiPhotoCheck, AiReference, AiWardrobeAnalysis, AiWishItem, AiWishVerdict } from "./schemas.ts";

export type TokenUsage = { inputTokens: number; outputTokens: number; /** Buscas na web feitas na chamada. */ webSearches?: number };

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
  /** Refs de peças que o usuário ainda não tem: o look é uma sugestão com elas. */
  suggestedRefs?: string[];
  /** Preferências do perfil e histórico de descartes. */
  context?: LookContext;
  /** Problemas da tentativa anterior, para o modelo corrigir. */
  feedback?: string[];
};

/** Peça desejada: pelo menos a imagem ou a descrição precisa vir. */
export type DescribeWishInput = {
  image?: ClassifyInput;
  /** Texto livre do usuário descrevendo a peça. */
  description?: string;
  /** Título e descrição lidos da página da loja, quando o desejo veio de um link. */
  pageText?: string;
};

export type AssessWishInput = {
  wish: ItemAttributes;
  /** Medidas calculadas por código; o parecer não pode contradizê-las. */
  fit: WishFit;
  /** Peças do guarda-roupa que podem dividir um look com o desejo. */
  candidates: Candidate[];
  profile: StyleProfile | null;
  preferences: { avoidedColors: string[]; restrictions: string[] };
  /** Nomes das peças parecidas que ele já tem. */
  similarNames: string[];
};

export type AnalyzeWardrobeInput = {
  /** Peças ativas do guarda-roupa (refs p1, p2...). */
  items: Candidate[];
  profile: StyleProfile | null;
  preferences: { avoidedColors: string[]; restrictions: string[] };
  /** Medidas calculadas por código; o diagnóstico não pode contradizê-las. */
  alignment: number | null;
  coverage: { category: string; count: number; good: boolean }[];
  /** Peças que já estão na lista de desejos, para não sugerir de novo. */
  wishNames: string[];
  maxSuggestions: number;
};

export type FindStoresInput = {
  query: string;
  /** Resumo da peça em uma linha, para o modelo conferir os resultados. */
  summary: string;
  /** Link que o próprio usuário informou; entra como primeira oferta. */
  productUrl?: string;
};

export type StoreSearchOutput = { offers: StoreOffer[]; note: string | null };

export interface AiProvider {
  readonly name: "anthropic" | "fake";
  classifyItem(input: ClassifyInput): Promise<AiCallMeta & { output: AiClassification }>;
  proposeLooks(input: ProposeLooksInput): Promise<AiCallMeta & { output: AiLooks }>;
  /** Confere se a foto serve para o provador (tela 29). */
  checkPersonPhoto(input: ClassifyInput): Promise<AiCallMeta & { output: AiPhotoCheck }>;
  /** Lê as roupas de uma imagem de referência (tela 34). */
  analyzeReference(input: ClassifyInput): Promise<AiCallMeta & { output: AiReference }>;
  /** Lê uma peça que o usuário pensa em comprar, por imagem ou descrição. */
  describeWish(input: DescribeWishInput): Promise<AiCallMeta & { output: AiWishItem }>;
  /** Parecer sobre a compra e combinações com o guarda-roupa. */
  assessWish(input: AssessWishInput): Promise<AiCallMeta & { output: AiWishVerdict }>;
  /** Diagnóstico do guarda-roupa e próximas compras sugeridas. */
  analyzeWardrobe(input: AnalyzeWardrobeInput): Promise<AiCallMeta & { output: AiWardrobeAnalysis }>;
  /** Procura a peça em lojas, com busca na web. Só devolve endereços que a busca trouxe. */
  findStores(input: FindStoresInput): Promise<AiCallMeta & { output: StoreSearchOutput }>;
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
