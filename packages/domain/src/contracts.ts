import { z } from "zod";
import {
  AVAILABILITIES,
  CATEGORIES,
  CLIMATES,
  COLOR_FAMILIES,
  FITS,
  LAYERS,
  LIMITS,
  LOOK_MODES,
  MATERIALS,
  OCCASIONS,
  OCCASION_FORMALITY,
  OCCASION_LABELS,
  OUTFIT_TYPES,
  PATTERNS,
  PERIODS,
  REQUIRED_SLOTS,
  SLOTS,
  STYLES,
  STYLE_FORMALITY_SLACK,
  SUBCATEGORIES,
  categoryOf,
} from "./taxonomy.ts";
import { EMPTY_REFERENCE_INSIGHTS, type ReferenceInsights } from "./onboarding.ts";

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "hexadecimal no formato #RRGGBB");

export const ColorSchema = z.object({
  name: z.string().min(1).max(40),
  family: z.enum(COLOR_FAMILIES),
  hex,
});
export type Color = z.infer<typeof ColorSchema>;

export const StyleAffinitiesSchema = z.partialRecord(z.enum(STYLES), z.number().min(0).max(1));
export type StyleAffinities = z.infer<typeof StyleAffinitiesSchema>;

/** Atributos de uma peça como ficam gravados depois da revisão do usuário. */
export const ItemAttributesSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    category: z.enum(CATEGORIES),
    subcategory: z.enum(SUBCATEGORIES),
    colorPrimary: ColorSchema,
    colorsSecondary: z.array(ColorSchema).max(3),
    pattern: z.enum(PATTERNS),
    formalityMin: z.number().int().min(1).max(5),
    formalityMax: z.number().int().min(1).max(5),
    climates: z.array(z.enum(CLIMATES)).min(1),
    material: z.enum(MATERIALS),
    materialInferred: z.boolean(),
    fit: z.enum(FITS),
    fitInferred: z.boolean(),
    layer: z.enum(LAYERS),
    styleAffinities: StyleAffinitiesSchema,
  })
  .refine((a) => a.formalityMin <= a.formalityMax, {
    message: "formalityMin deve ser menor ou igual a formalityMax",
    path: ["formalityMin"],
  })
  .refine((a) => categoryOf(a.subcategory) === a.category, {
    message: "subcategoria não pertence à categoria",
    path: ["subcategory"],
  });
export type ItemAttributes = z.infer<typeof ItemAttributesSchema>;

export const REJECTION_REASONS = [
  "NONE",
  "MULTIPLE_ITEMS",
  "NOT_CLOTHING",
  "TOO_DARK_OR_BLURRY",
  "OTHER",
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

/** Peça como o motor de looks enxerga (linha READY do banco, já validada). */
export type WardrobeItem = ItemAttributes & {
  id: string;
  availability: (typeof AVAILABILITIES)[number];
};

export const StyleProfileSchema = z.object({
  current: z.array(z.enum(STYLES)).min(1).max(3),
  desired: z.array(z.enum(STYLES)).min(1).max(3),
});
export type StyleProfile = z.infer<typeof StyleProfileSchema>;

/** Sem onboarding na POC, este é o perfil usado quando o app não manda um. */
export const DEFAULT_STYLE_PROFILE: StyleProfile = {
  current: ["CASUAL"],
  desired: ["SMART_CASUAL"],
};

export const GenerateLooksRequestSchema = z.object({
  occasion: z.enum(OCCASIONS),
  /** Ocasião escrita pelo usuário, com occasion OTHER: "vou para a igreja, mas quero algo mais street". */
  occasionText: z.string().trim().max(LIMITS.occasionTextMaxLength).optional(),
  /** Tipo de look pedido desta vez. Sem ele, a direção vem do perfil e do modo. */
  style: z.enum(STYLES).optional(),
  mode: z.enum(LOOK_MODES).default("TRANSITION"),
  climate: z.enum(CLIMATES),
  temperatureC: z.number().min(-30).max(55).optional(),
  period: z.enum(PERIODS),
  requiredItemId: z.uuid().optional(),
  /** "Usar mesmo assim": categorias em que o usuário aceitou peças fora do clima ou da ocasião. */
  relaxCategories: z.array(z.enum(REQUIRED_SLOTS)).max(3).optional(),
  note: z.string().trim().max(LIMITS.noteMaxLength).optional(),
  profile: StyleProfileSchema.default(DEFAULT_STYLE_PROFILE),
});
export type GenerateLooksRequest = z.infer<typeof GenerateLooksRequestSchema>;
export type GenerateLooksInput = z.input<typeof GenerateLooksRequestSchema>;

/** Faixa de formalidade do pedido: a da ocasião, alargada pelo tipo de look. */
export function formalityRange(request: Pick<GenerateLooksRequest, "occasion" | "style">): [min: number, max: number] {
  const [min, max] = OCCASION_FORMALITY[request.occasion];
  const [down, up] = request.style ? STYLE_FORMALITY_SLACK[request.style] : [0, 0];
  return [Math.max(1, min - down), Math.min(5, max + up)];
}

/** Nome da ocasião para exibir: o texto do usuário, encurtado, ou o rótulo. */
export function occasionTitle(request: Pick<GenerateLooksRequest, "occasion" | "occasionText">, maxLength = 28): string {
  const text = request.occasionText?.trim();
  if (!text) return OCCASION_LABELS[request.occasion];
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

export const OutfitItemSchema = z.object({
  itemId: z.string(),
  slot: z.enum(SLOTS),
});
export type OutfitItem = z.infer<typeof OutfitItemSchema>;

export const OutfitSchema = z.object({
  type: z.enum(OUTFIT_TYPES),
  name: z.string().min(1).max(60),
  items: z.array(OutfitItemSchema).min(3),
  explanation: z.string().min(1),
  stylingTips: z.array(z.string().min(1)),
});
export type Outfit = z.infer<typeof OutfitSchema>;

export const MISSING_REASONS = ["NONE_OWNED", "UNAVAILABLE", "OCCASION", "CLIMATE"] as const;

export const MissingCategorySchema = z.object({
  category: z.enum(["TOP", "BOTTOM", "FOOTWEAR"]),
  owned: z.number().int(),
  /** Motivo predominante que tirou as peças dessa categoria da disputa. */
  reason: z.enum(MISSING_REASONS),
  /** Texto pronto para a tela 23. */
  message: z.string(),
});
export type MissingCategory = z.infer<typeof MissingCategorySchema>;

export const SlotOptionsSchema = z.object({
  category: z.enum(["TOP", "BOTTOM", "FOOTWEAR"]),
  options: z.number().int(),
});

export const UsageSchema = z.object({
  used: z.number().int(),
  limit: z.number().int(),
});

/** Resposta de POST /functions/v1/generate-looks. */
export const GenerateLooksResponseSchema = z.object({
  generationId: z.uuid(),
  provider: z.string(),
  model: z.string().nullable(),
  outfits: z.array(OutfitSchema.extend({ id: z.uuid() })),
  limitations: z.array(z.string()),
  missingCategories: z.array(MissingCategorySchema),
  slotOptions: z.array(SlotOptionsSchema),
  usage: UsageSchema,
});
export type GenerateLooksResponse = z.infer<typeof GenerateLooksResponseSchema>;

/** Resposta de POST /functions/v1/classify-item. */
export const ClassifyItemResponseSchema = z.object({
  itemId: z.uuid(),
  status: z.enum(["REVIEW_REQUIRED", "FAILED"]),
  provider: z.string(),
  model: z.string().nullable(),
  failureReason: z.string().nullable(),
});
export type ClassifyItemResponse = z.infer<typeof ClassifyItemResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Versão do texto de autorização da tela 28. Mude ao alterar o texto. */
export const TRYON_CONSENT_VERSION = "2026-12-15";
/** Versões ainda aceitas: builds já instalados mostram o texto anterior. */
export const TRYON_CONSENT_ACCEPTED: readonly string[] = ["2026-12-01", TRYON_CONSENT_VERSION];

/** Versão do pedido de permissão para enviar dados a serviços de IA. Mude ao alterar o texto. */
export const AI_CONSENT_VERSION = "2026-12-15";

/** Denúncia de conteúdo gerado por IA. Os valores estão no check da tabela content_reports. */
export type ReportTarget = "LOOK" | "TRYON_PREVIEW" | "WISH" | "WARDROBE_ANALYSIS";
export const REPORT_REASONS = ["OFFENSIVE", "SEXUAL", "WRONG", "OTHER"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  OFFENSIVE: "Ofensivo ou discriminatório",
  SEXUAL: "Nudez ou conteúdo sexual",
  WRONG: "Errado ou enganoso",
  OTHER: "Outro motivo",
};
export const REPORT_DETAILS_MAX = 500;

/** "Enviar uma sugestão". Os valores e o tamanho estão nos checks da tabela app_feedback. */
export const FEEDBACK_TOPICS = ["LOOKS", "TRYON", "WARDROBE", "PLAN", "OTHER"] as const;
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];
export const FEEDBACK_TOPIC_LABELS: Record<FeedbackTopic, string> = {
  LOOKS: "Looks",
  TRYON: "Provador",
  WARDROBE: "Guarda-roupa",
  PLAN: "Assinatura",
  OTHER: "Outro",
};
export const FEEDBACK_MAX = 1000;

export const PhotoCheckSchema = z.object({
  fullBody: z.boolean(),
  lighting: z.boolean(),
  singlePerson: z.boolean(),
  approved: z.boolean(),
  /** Frase pronta para a tela 29 quando a foto é reprovada. */
  reason: z.string().nullable(),
});
export type PhotoCheck = z.infer<typeof PhotoCheckSchema>;

/** Resposta de POST /functions/v1/tryon-photo. */
export const TryonPhotoResponseSchema = z.object({
  action: z.enum(["check", "confirm"]),
  provider: z.string(),
  check: PhotoCheckSchema,
  /** true quando a foto candidata passou a ser a foto em uso. */
  confirmed: z.boolean(),
});
export type TryonPhotoResponse = z.infer<typeof TryonPhotoResponseSchema>;

/** Resposta de POST /functions/v1/generate-tryon. */
export const GenerateTryonResponseSchema = z.object({
  previewId: z.uuid(),
  lookId: z.uuid(),
  status: z.enum(["READY", "FAILED"]),
  provider: z.string(),
  model: z.string().nullable(),
  failureReason: z.string().nullable(),
  usage: UsageSchema,
});
export type GenerateTryonResponse = z.infer<typeof GenerateTryonResponseSchema>;

/** Preferências e histórico que acompanham o pedido de look até o prompt. */
export type LookContext = {
  avoidedColors: string[];
  restrictions: string[];
  dressCode: string | null;
  /** Resumo das referências de estilo salvas pelo usuário. */
  references: ReferenceInsights;
  dismissalFeedback: string[];
};

export const EMPTY_LOOK_CONTEXT: LookContext = {
  avoidedColors: [],
  restrictions: [],
  dressCode: null,
  references: EMPTY_REFERENCE_INSIGHTS,
  dismissalFeedback: [],
};

/** Resposta de POST /functions/v1/analyze-reference. */
export const AnalyzeReferenceResponseSchema = z.object({
  referenceId: z.uuid(),
  status: z.enum(["READY", "FAILED"]),
  provider: z.string(),
  traits: z.array(z.string()),
  failureReason: z.string().nullable(),
});
export type AnalyzeReferenceResponse = z.infer<typeof AnalyzeReferenceResponseSchema>;
