import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AVOID_COLORS,
  DECLARED_STYLES,
  DECLARED_STYLE_LABELS,
  DRESS_CODES,
  DRESS_CODE_LABELS,
  GOALS,
  GOAL_LABELS,
  QUIZ_ANSWERS,
  QUIZ_ANSWER_LABELS,
  QUIZ_BASE_COUNT,
  RESTRICTIONS,
  RESTRICTION_LABELS,
  ROUTINES,
  ROUTINE_LABELS,
  STYLES,
  STYLE_DESCRIPTIONS,
  STYLE_LABELS,
  computeDna,
  pickExtraImages,
  pickQuizImages,
  type OnboardingAnswers,
  type QuizAnswer,
  type QuizResponse,
  type StyleDna,
} from "@vesto/domain";
import { QUIZ_ASSETS } from "@/lib/quiz-assets";
import { FieldScrollContext, useFieldScroll } from "@/ui/field-scroll";
import { Button, Card, Chip, Segmented } from "@/ui/kit";
import { ProgressBar, SelectCard } from "@/ui/forms";
import { color, radius, space, typography } from "@/ui/theme";

// Conteúdo das etapas 2 a 7 do onboarding. Cada etapa é um componente
// controlado, usado tanto no primeiro acesso (respostas locais) quanto na
// edição pelo perfil (respostas já gravadas).

export type Answers = Partial<OnboardingAnswers>;
type StepProps = { value: Answers; onChange: (changes: Answers) => void };

/** Moldura das etapas: voltar, barra de progresso, contador e botões fixos na base. */
export function StepShell({
  step,
  title,
  subtitle,
  footer,
  children,
  trailing,
}: {
  /** Etapa de 2 a 8, ou null na edição pelo perfil (sem barra de progresso). */
  step: number | null;
  title: string;
  subtitle?: string;
  footer: ReactNode;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const field = useFieldScroll();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: color.background.primary, paddingTop: insets.top + 12 }}
    >
      <View style={styles.header}>
        <Pressable testID="nav-back" accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} onPress={() => router.back()} style={styles.back}>
          <Text style={{ fontSize: 30, lineHeight: 34, color: color.text.primary }}>‹</Text>
        </Pressable>
        {step !== null && (
          <>
            <View style={{ flex: 1 }} accessibilityLabel={`Etapa ${step} de 8`}>
              <ProgressBar value={step / 8} height={6} />
            </View>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>{step} de 8</Text>
          </>
        )}
      </View>
      <FieldScrollContext.Provider value={field.reveal}>
      <ScrollView ref={field.scroll} onScroll={field.onScroll} onLayout={field.onLayout} scrollEventThrottle={32} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {title !== "" && (
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
            <Text accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary, flex: 1 }]}>
              {title}
            </Text>
            {trailing}
          </View>
        )}
        {subtitle && <Text style={[typography.bodyLg, { color: color.text.secondary, marginTop: -4 }]}>{subtitle}</Text>}
        {children}
      </ScrollView>
      </FieldScrollContext.Provider>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.screenBottom) }]}>{footer}</View>
    </KeyboardAvoidingView>
  );
}

export function GoalStep({ value, onChange }: StepProps) {
  return (
    <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
      {GOALS.map((goal) => (
        <SelectCard
          key={goal}
          testID={`goal-${goal}`}
          title={GOAL_LABELS[goal].title}
          hint={GOAL_LABELS[goal].hint}
          selected={value.goal === goal}
          onPress={() => onChange({ goal })}
        />
      ))}
    </View>
  );
}

export function RoutineStep({ value, onChange }: StepProps) {
  const routines = value.routines ?? [];
  const toggle = (routine: (typeof ROUTINES)[number]) =>
    onChange({ routines: routines.includes(routine) ? routines.filter((r) => r !== routine) : [...routines, routine] });
  return (
    <>
      <View style={styles.grid2}>
        {ROUTINES.map((routine) => (
          <View key={routine} style={styles.cell2}>
            <Chip block testID={`routine-${routine}`} label={ROUTINE_LABELS[routine]} selected={routines.includes(routine)} onPress={() => toggle(routine)} />
          </View>
        ))}
      </View>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15, marginTop: 6 }]}>Como é a roupa no seu trabalho?</Text>
      <Segmented
        testID="dress-code"
        value={value.dressCode ?? ("" as never)}
        onChange={(dressCode) => onChange({ dressCode })}
        options={DRESS_CODES.map((code) => ({ value: code, label: DRESS_CODE_LABELS[code] }))}
      />
    </>
  );
}

export function DeclaredStyleStep({ value, onChange }: StepProps) {
  return (
    <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
      {DECLARED_STYLES.map((style) => (
        <SelectCard
          key={style}
          testID={`declared-${style}`}
          title={DECLARED_STYLE_LABELS[style].title}
          hint={DECLARED_STYLE_LABELS[style].hint}
          selected={value.declaredStyle === style}
          onPress={() => onChange({ declaredStyle: style })}
        />
      ))}
    </View>
  );
}

export function PreferencesStep({ value, onChange }: StepProps) {
  const avoided = value.avoidedColors ?? [];
  const restrictions = value.restrictions ?? [];
  return (
    <>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>Cores que não uso</Text>
      <View style={styles.swatches}>
        {AVOID_COLORS.map((entry) => {
          const selected = avoided.includes(entry.code);
          return (
            <Pressable
              key={entry.code}
              testID={`avoid-${entry.code}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={entry.label}
              onPress={() => onChange({ avoidedColors: selected ? avoided.filter((c) => c !== entry.code) : [...avoided, entry.code] })}
              style={styles.swatchCell}
            >
              <View style={[styles.swatchRing, selected && { borderColor: color.text.primary }]}>
                <View style={[styles.swatch, { backgroundColor: entry.hex }]} />
              </View>
              <Text style={[typography.bodySm, { color: color.text.primary, fontSize: 12 }]}>{entry.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15, marginTop: 6 }]}>Conforto e restrições</Text>
      <View style={{ gap: 8 }}>
        {RESTRICTIONS.map((restriction) => {
          const selected = restrictions.includes(restriction);
          return (
            <Pressable
              key={restriction}
              testID={`restriction-${restriction}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange({ restrictions: selected ? restrictions.filter((r) => r !== restriction) : [...restrictions, restriction] })}
              style={[styles.option, selected && styles.optionOn]}
            >
              <Text style={[typography.bodyLg, { color: color.text.primary, flex: 1, fontFamily: typography.titleSection.fontFamily }]}>
                {RESTRICTION_LABELS[restriction]}
              </Text>
              {selected && <Text style={[typography.tag, { color: color.text.onSelected }]}>Marcado</Text>}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

/**
 * Teste visual (etapa 5): uma imagem por vez; cada toque avança. Depois das 18
 * imagens balanceadas, entram até seis extras se a evidência for insuficiente.
 */
export function QuizStep({ seed, onDone }: { seed: number; onDone: (responses: QuizResponse[]) => void }) {
  const base = useMemo(() => pickQuizImages(seed), [seed]);
  const [responses, setResponses] = useState<QuizResponse[]>([]);
  const [extras, setExtras] = useState<ReturnType<typeof pickQuizImages> | null>(null);
  const queue = extras ? [...base, ...extras] : base;
  const image = queue[responses.length];
  // A foto é retrato (3:4). Ela ocupa o que sobra da tela acima das respostas,
  // para que os botões apareçam sem rolar; em tela baixa, fica com o mínimo.
  const window = useWindowDimensions();
  const photoHeight = Math.round(
    Math.min(((window.width - 2 * space.screenX) * 4) / 3, Math.max(QUIZ_PHOTO_MIN, window.height - QUIZ_CHROME)),
  );

  useEffect(() => {
    if (responses.length < queue.length) return;
    if (extras === null) {
      const more = pickExtraImages(responses, seed);
      if (more.length > 0) {
        setExtras(more);
        return;
      }
    }
    onDone(responses);
    // onDone muda a cada render do pai; a conclusão depende só das respostas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [responses, queue.length, extras, seed]);

  if (!image) return null;
  const answer = (value: QuizAnswer) => setResponses((list) => [...list, { imageId: image.id, answer: value }]);

  return (
    <>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>
          {extras ? "Mais algumas para ter certeza" : "Responda pelo conjunto, não por uma peça"}
        </Text>
        <Text testID="quiz-counter" style={[typography.bodySm, { color: color.text.secondary }]}>
          {responses.length + 1} de {queue.length}
        </Text>
      </View>
      <Image
        source={QUIZ_ASSETS[image.id]}
        testID={`quiz-image-${image.style}`}
        accessibilityLabel={image.caption}
        contentFit="cover"
        transition={120}
        style={[styles.quizImage, { height: photoHeight }]}
      />
      <View style={{ gap: 8 }}>
        {QUIZ_ANSWERS.map((value) =>
          value === "UNSURE" ? (
            <Button key={value} variant="text" testID={`quiz-${value}`} label={QUIZ_ANSWER_LABELS[value]} onPress={() => answer(value)} />
          ) : (
            <Pressable key={value} testID={`quiz-${value}`} accessibilityRole="button" onPress={() => answer(value)} style={({ pressed }) => [styles.option, pressed && styles.optionOn]}>
              <Text style={[typography.bodyLg, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>
                {QUIZ_ANSWER_LABELS[value]}
              </Text>
            </Pressable>
          ),
        )}
      </View>
    </>
  );
}

export const QUIZ_TOTAL = QUIZ_BASE_COUNT;

/** Altura do que cerca a foto no teste: cabeçalho, título, respostas e margens. */
const QUIZ_CHROME = 548;
const QUIZ_PHOTO_MIN = 300;

/** Conteúdo da tela 08: estilo principal, "hoje" e "quer chegar", e as seis maiores afinidades. */
export function DnaSummary({ dna }: { dna: StyleDna }) {
  const ranked = STYLES.filter((s) => (dna.desired[s] ?? 0) > 0)
    .sort((a, b) => dna.desired[b]! - dna.desired[a]!)
    .slice(0, 6);
  const primary = dna.primaryDesired;
  return (
    <>
      <View style={{ gap: 4 }}>
        <Text style={[typography.overline, { color: color.text.secondary }]}>Seu DNA de estilo</Text>
        <Text testID="dna-primary" style={[typography.headingXl, { color: color.text.primary }]}>
          {primary ? STYLE_LABELS[primary] : "Ainda inconclusivo"}
        </Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          {primary
            ? STYLE_DESCRIPTIONS[primary]
            : "Suas respostas não apontaram um estilo com clareza. Refaça o teste ou siga em frente: o diagnóstico melhora conforme você cadastra peças e usa looks."}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={[styles.dnaCard, { backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default }]}>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Hoje você veste</Text>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>
            {dna.primaryCurrent ? STYLE_LABELS[dna.primaryCurrent] : "A descobrir"}
          </Text>
        </View>
        <View style={[styles.dnaCard, { backgroundColor: color.brand.primary }]}>
          <Text style={[typography.bodySm, { color: color.text.onPrimaryMuted }]}>Quer chegar em</Text>
          <Text style={[typography.titleSection, { color: color.text.onPrimary }]}>{primary ? STYLE_LABELS[primary] : "A descobrir"}</Text>
        </View>
      </View>
      {ranked.length > 0 && (
        <Card style={{ paddingVertical: 14, gap: 12 }}>
          {ranked.map((style) => {
            const percent = Math.round(dna.desired[style]! * 100);
            return (
              <View key={style} style={{ gap: 6 }} accessibilityLabel={`${STYLE_LABELS[style]}: ${percent}%`}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={[typography.bodyMd, { color: color.text.primary }]}>{STYLE_LABELS[style]}</Text>
                  <Text style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>{percent}%</Text>
                </View>
                <ProgressBar value={dna.desired[style]!} />
              </View>
            );
          })}
        </Card>
      )}
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        Diagnóstico preliminar. As afinidades são independentes e não somam 100%.
      </Text>
    </>
  );
}

export function dnaOf(answers: OnboardingAnswers): StyleDna {
  return computeDna(answers);
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.screenX, minHeight: 44 },
  back: { minWidth: 32, minHeight: 44, justifyContent: "center" },
  content: { paddingHorizontal: space.screenX, paddingTop: 24, paddingBottom: 24, gap: space.section },
  footer: { paddingHorizontal: space.screenX, paddingTop: 12, gap: space.itemTight },
  grid2: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, rowGap: 8 },
  cell2: { width: "50%", paddingHorizontal: 4 },
  swatches: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  swatchCell: { width: "20%", alignItems: "center", gap: 6, minHeight: 68 },
  swatchRing: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: color.border.input },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", borderRadius: radius.input, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, paddingHorizontal: 16 },
  optionOn: { backgroundColor: color.surface.selected, borderColor: color.brand.primary },
  // O fundo é o das fotos (scripts/generate-quiz.mjs), para a troca de imagem não piscar.
  quizImage: { aspectRatio: 3 / 4, alignSelf: "center", borderRadius: radius.cardLg, backgroundColor: "#F1EDE4", overflow: "hidden" },
  dnaCard: { flex: 1, borderRadius: radius.control, padding: 14, gap: 4 },
});
