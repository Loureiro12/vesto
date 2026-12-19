import { z } from "zod";
import { LIMITS, SLOTS } from "./taxonomy.ts";

// Análise do guarda-roupa (tela 25): um diagnóstico curto e as próximas
// compras sugeridas pela IA. A IA propõe as peças; o código mede cada uma
// (quantas peças combinam, quanto sobe o alinhamento) antes de gravar.

export const ANALYSIS_LIMITS = {
  /** A análise só faz sentido com o guarda-roupa mínimo cadastrado. */
  minItems: LIMITS.activationItems,
  /** Cada análise é uma chamada de IA. */
  perMonth: 5,
  maxSuggestions: 5,
  /** Peças enviadas à IA: as mais recentes, se houver mais que isto. */
  maxItems: 80,
  /** Com esta diferença na contagem de peças, a análise é dada como desatualizada. */
  staleAfterItems: 3,
} as const;

export const WardrobeSuggestionSchema = z.object({
  /** Nome curto da peça sugerida: "Tênis de couro branco". */
  name: z.string(),
  category: z.enum(SLOTS),
  /** Descrição pronta para virar um desejo e para buscar em lojas. */
  description: z.string(),
  reason: z.string(),
  /** Peças disponíveis do guarda-roupa que podem dividir um look com ela. */
  pairCount: z.number().int(),
  /** Pontos de alinhamento ganhos com ela, e o total resultante; null sem estilo desejado. */
  gain: z.number().int().nullable(),
  result: z.number().int().nullable(),
});
export type WardrobeSuggestion = z.infer<typeof WardrobeSuggestionSchema>;

export const WardrobeAnalysisSchema = z.object({
  headline: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  suggestions: z.array(WardrobeSuggestionSchema),
});
export type WardrobeAnalysis = z.infer<typeof WardrobeAnalysisSchema>;

export const WARDROBE_ANALYSIS_STATUSES = ["PROCESSING", "READY", "FAILED"] as const;
export type WardrobeAnalysisStatus = (typeof WARDROBE_ANALYSIS_STATUSES)[number];

/** Uma linha por usuário: a análise mais recente substitui a anterior. */
export type WardrobeAnalysisRow = {
  id: string;
  user_id: string;
  status: WardrobeAnalysisStatus;
  failure_reason: string | null;
  analysis: unknown;
  /** Peças ativas no momento da análise. */
  item_count: number;
  analyzed_at: string | null;
  updated_at: string;
};
export const WARDROBE_ANALYSIS_COLUMNS = "id,user_id,status,failure_reason,analysis,item_count,analyzed_at,updated_at";

export function parseWardrobeAnalysis(row: Pick<WardrobeAnalysisRow, "analysis">): WardrobeAnalysis | null {
  const parsed = WardrobeAnalysisSchema.safeParse(row.analysis);
  return parsed.success ? parsed.data : null;
}

/** O guarda-roupa mudou o bastante para valer uma análise nova? */
export function analysisIsStale(row: Pick<WardrobeAnalysisRow, "item_count">, itemCount: number): boolean {
  return Math.abs(itemCount - row.item_count) >= ANALYSIS_LIMITS.staleAfterItems;
}

export type AnalyzeWardrobeResponse = {
  status: "READY" | "FAILED";
  provider: string;
  failureReason: string | null;
};
