import {
  AVOID_COLORS,
  AffinitiesSchema,
  DRESS_CODE_LABELS,
  EMPTY_LOOK_CONTEXT,
  OCCASION_LABELS,
  RESTRICTION_LABELS,
  blendWithReferences,
  summarizeDismissals,
  summarizeReferences,
  type Affinities,
  type DressCode,
  type LookContext,
  type Occasion,
  type ReferenceIntent,
  type Restriction,
  type SuggestionPreferences,
} from "@vesto/domain";
import type { Session } from "./http.ts";

// O que o stylist sabe do usuário além das peças: usado por generate-looks e suggest-looks.

type ProfileRow = {
  dress_code: string | null;
  avoided_colors: string[];
  restrictions: string[];
  style_current: unknown;
  style_desired: unknown;
};

type ReferenceRow = { traits: string[]; style_affinities: unknown; intent: ReferenceIntent; liked: string[] };

/** Preferências do perfil, referências de estilo e descartes dos últimos 60 dias. */
export async function loadLookContext(supabase: Session["supabase"], occasion: Occasion) {
  const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const [profile, references, dismissed] = await Promise.all([
    supabase.from("profiles").select("dress_code,avoided_colors,restrictions,style_current,style_desired").maybeSingle<ProfileRow>(),
    supabase.from("style_references").select("traits,style_affinities,intent,liked").eq("status", "READY").returns<ReferenceRow[]>(),
    supabase
      .from("looks")
      .select("dismiss_reasons,look_generations(request)")
      .gte("dismissed_at", since)
      .returns<{ dismiss_reasons: string[]; look_generations: { request: { occasion?: Occasion } } | null }[]>(),
  ]);
  if (profile.error) throw profile.error;
  if (references.error) throw references.error;
  if (dismissed.error) throw dismissed.error;

  const row = profile.data;
  // Afinidades fora do formato viram vazio: a referência ainda conta pelas características.
  const refs = (references.data ?? []).map((r) => {
    const affinities = AffinitiesSchema.safeParse(r.style_affinities);
    return { ...r, style_affinities: (affinities.success ? affinities.data : {}) as Affinities };
  });
  const current = AffinitiesSchema.safeParse(row?.style_current);
  const desired = AffinitiesSchema.safeParse(row?.style_desired);
  const hasDna = current.success && desired.success && Object.keys(desired.data).length > 0;
  const workOccasion = occasion === "WORK" || occasion === "MEETING";

  const look: LookContext = row
    ? {
        avoidedColors: row.avoided_colors.flatMap((code) => AVOID_COLORS.find((c) => c.code === code)?.label ?? []),
        restrictions: row.restrictions.flatMap((code) => RESTRICTION_LABELS[code as Restriction] ?? []),
        dressCode: workOccasion && row.dress_code ? (DRESS_CODE_LABELS[row.dress_code as DressCode] ?? null) : null,
        references: summarizeReferences(refs),
        dismissalFeedback: summarizeDismissals(
          (dismissed.data ?? []).map((d) => ({
            occasion: OCCASION_LABELS[d.look_generations?.request.occasion ?? "OTHER"] ?? "outra ocasião",
            reasons: d.dismiss_reasons,
          })),
        ),
      }
    : EMPTY_LOOK_CONTEXT;
  // As referências puxam a direção de estilo do pedido: as do estilo desejado
  // ajustam o DNA desejado, e as do atual, o atual. O DNA gravado não muda.
  const dna = hasDna
    ? {
        current: blendWithReferences(current.data, refs.filter((r) => r.intent === "CURRENT")),
        desired: blendWithReferences(desired.data, refs.filter((r) => r.intent === "DESIRED")),
      }
    : null;
  const preferences: SuggestionPreferences = { avoidedColors: row?.avoided_colors ?? [], restrictions: row?.restrictions ?? [] };
  return { look, dna, preferences };
}
