// Custo estimado de cada chamada de IA, em dólares, para o registro de uso
// (tabela usage_events) e para o painel. É uma estimativa pelos preços de
// tabela: a fatura dos fornecedores é a referência.

export type CostInput = {
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  /** Imagens geradas (tratamento da peça ou prévia do provador). */
  images?: number;
  /** Buscas na web feitas pelo modelo. */
  webSearches?: number;
};

export type CostEnv = {
  /** Preço por imagem gerada, em dólares. Ajuste conforme a fatura do Google. */
  IMAGE_COST_USD?: string;
  /** Preço por busca na web, em dólares. */
  WEB_SEARCH_COST_USD?: string;
};

/** Dólares por milhão de tokens (entrada, saída), pelo começo do nome do modelo. */
const TOKEN_PRICES: [prefix: string, input: number, output: number][] = [
  ["claude-haiku-5-5", 0.1, 0.5],
  ["claude-sonnet-5", 2, 10],
  ["claude-opus-5-5", 4, 20],
];
/** Modelo desconhecido: assume o preço do Sonnet, para não subestimar. */
const FALLBACK_PRICE: [number, number] = [2, 10];

export const DEFAULT_IMAGE_COST_USD = 0.04;
export const DEFAULT_WEB_SEARCH_COST_USD = 0.01;

const positive = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return value && Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

export function estimateCostUsd(input: CostInput, env: CostEnv = {}): number {
  const price = TOKEN_PRICES.find(([prefix]) => input.model?.startsWith(prefix));
  const [inputPrice, outputPrice] = price ? [price[1], price[2]] : FALLBACK_PRICE;
  const tokens = input.model ? ((input.inputTokens ?? 0) * inputPrice + (input.outputTokens ?? 0) * outputPrice) / 1e6 : 0;
  const images = (input.images ?? 0) * positive(env.IMAGE_COST_USD, DEFAULT_IMAGE_COST_USD);
  const searches = (input.webSearches ?? 0) * positive(env.WEB_SEARCH_COST_USD, DEFAULT_WEB_SEARCH_COST_USD);
  return Math.round((tokens + images + searches) * 1e6) / 1e6;
}
