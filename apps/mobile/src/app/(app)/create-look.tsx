import { Redirect, Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import {
  CLIMATES,
  CLIMATE_LABELS,
  LIMITS,
  LOOK_MODES,
  LOOK_MODE_DESCRIPTIONS,
  LOOK_MODE_LABELS,
  OCCASIONS,
  OCCASION_LABELS,
  PERIODS,
  PERIOD_LABELS,
  STYLES,
  STYLE_DESCRIPTIONS,
  STYLE_LABELS,
  occasionTitle,
  slotsWithoutPieces,
  periodFromHour,
  type Climate,
  type LookMode,
  type Occasion,
  type Period,
  thumbnailOf,
  type Style,
} from "@vesto/domain";
import { ApiError, isNetworkError, useGenerateLooks, useGenerationUsage, useItems, useSignedUrls, useTryonProfile } from "@/lib/api";
import { useNoLookYet } from "@/lib/first-steps";
import { useWeather } from "@/lib/weather";
import { LookLoading } from "@/ui/look-loading";
import { OfflineScreen } from "@/ui/offline";
import { Button, Card, InfoBox, Photo, Screen, Segmented } from "@/ui/kit";
import { ItemPicker } from "@/ui/item-picker";
import { TextField } from "@/ui/forms";
import { ChoiceIcon, type ChoiceIconName } from "@/ui/icons";
import { PLAN_LIMITS } from "@vesto/domain";
import { openPaywall } from "@/lib/paywall";
import { UpgradeHint } from "@/ui/upgrade";
import { color, radius, typography } from "@/ui/theme";

// Tela 19 (Criar look), uma pergunta por etapa: ocasião, quando, estilo e
// conferência. Com a localização permitida, o clima vem preenchido pela
// temperatura do momento; a escolha manual continua valendo sempre.
// A peça que o usuário faz questão de usar pode ser escolhida logo na primeira
// etapa (ou na conferência) e entra em todos os looks gerados.

type Step = "occasion" | "custom" | "when" | "style" | "review";

const STEP_NUMBER: Record<Step, number> = { occasion: 1, custom: 1, when: 2, style: 3, review: 4 };
const STEP_TITLE: Record<Step, string> = {
  occasion: "Para onde você vai?",
  custom: "Conte a ocasião",
  when: "Quando vai ser?",
  style: "Qual estilo você quer?",
  review: "Tudo certo?",
};
const PREVIOUS: Record<Exclude<Step, "occasion">, Step> = { custom: "occasion", when: "occasion", style: "when", review: "style" };
const TOTAL_STEPS = 4;

/** O que as etapas 2 e 3 alteram na hora; voltar sem salvar desfaz. */
type Choices = { climateChoice: Climate | null; period: Period; style: Style | null; mode: LookMode };

export default function CreateLook() {
  const params = useLocalSearchParams<{ mode?: string; requiredItemId?: string }>();
  const items = useItems();
  const usage = useGenerationUsage();
  const generate = useGenerateLooks();
  const tryon = useTryonProfile();
  const weather = useWeather();

  const [step, setStep] = useState<Step>("occasion");
  // Preenchido quando a etapa foi aberta pelo "Mudar" da conferência.
  const [beforeEdit, setBeforeEdit] = useState<Choices | null>(null);
  const editing = beforeEdit !== null;

  const [occasion, setOccasion] = useState<Occasion | null>(null);
  // O rascunho fica guardado se o usuário passar por uma ocasião pronta.
  const [draft, setDraft] = useState("");
  const [occasionText, setOccasionText] = useState("");
  const [choices, setChoices] = useState<Choices>(() => ({
    // null: segue o clima automático (ou "ameno" sem localização).
    climateChoice: null,
    period: periodFromHour(new Date().getHours()),
    // null: segue o estilo do perfil, com o modo escolhido.
    style: null,
    mode: LOOK_MODES.find((m) => m === params.mode) ?? "TRANSITION",
  }));
  const { climateChoice, period, style, mode } = choices;
  const choose = (changes: Partial<Choices>) => setChoices((current) => ({ ...current, ...changes }));
  // null segue a preferência "Prévia automática" do perfil até o usuário mexer.
  const [previewChoice, setPreviewChoice] = useState<boolean | null>(null);
  const preview = previewChoice ?? tryon.data?.auto_preview ?? false;
  const [requiredItemId, setRequiredItemId] = useState<string | null>(params.requiredItemId ?? null);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);

  const forecast = weather.status === "ready" ? weather.weather : null;
  const climate = climateChoice ?? forecast?.climate ?? "MILD";
  // A temperatura só acompanha o pedido enquanto o clima for o medido.
  const temperatureC = forecast && climate === forecast.climate ? forecast.temperatureC : undefined;

  const available = (items.data ?? []).filter(
    (i) => i.status === "READY" && i.availability === "AVAILABLE" && i.category !== "FULL_BODY",
  );
  const noLookYet = useNoLookYet();
  const firstLook = noLookYet && items.data !== undefined && slotsWithoutPieces(available).length > 0;
  const required = available.find((i) => i.id === requiredItemId);
  const requiredName = required ? (required.name ?? "a peça escolhida") : null;
  // Fotos das peças que se revezam na espera da geração.
  const urls = useSignedUrls(available.map(thumbnailOf));
  const photosOf = (category: string) =>
    available.filter((i) => i.category === category).flatMap((i) => urls[thumbnailOf(i) ?? ""] ?? []);
  const remaining = usage.data ? Math.max(0, usage.data.limit - usage.data.used) : null;

  const goTo = (next: Step) => {
    generate.reset();
    setStep(next);
  };
  const advance = (next: Step) => {
    setBeforeEdit(null);
    goTo(editing ? "review" : next);
  };
  const edit = (target: Step) => {
    setBeforeEdit(choices);
    goTo(target);
  };
  const goBack = () => {
    if (beforeEdit && step !== "custom") {
      setChoices(beforeEdit);
      setBeforeEdit(null);
      return goTo("review");
    }
    if (step === "occasion") return router.back();
    goTo(PREVIOUS[step]);
  };

  // Na primeira etapa e durante a geração, voltar sai da tela, como sempre.
  const leavesOnBack = (step === "occasion" && !editing) || generate.isPending;
  const back = useRef(goBack);
  useEffect(() => {
    back.current = goBack;
  });
  useEffect(() => {
    if (leavesOnBack) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      back.current();
      return true;
    });
    return () => subscription.remove();
  }, [leavesOnBack]);

  // O leitor de tela precisa saber que a pergunta mudou.
  const announced = useRef<Step>("occasion");
  useEffect(() => {
    if (announced.current === step) return;
    announced.current = step;
    AccessibilityInfo.announceForAccessibility(`Passo ${STEP_NUMBER[step]} de ${TOTAL_STEPS}. ${STEP_TITLE[step]}`);
  }, [step]);

  // Sem looks no mês, o painel abre assim que a pessoa chega, antes das perguntas.
  const warned = useRef(false);
  const outOfLooks = remaining === 0 && !usage.isFetching;
  useEffect(() => {
    if (!outOfLooks || warned.current) return;
    warned.current = true;
    openPaywall({ name: "limit", kind: "GENERATION" });
  }, [outOfLooks]);

  const submit = (chosenStyle: Style | null = style) => {
    if (!occasion) return;
    if (remaining === 0) return openPaywall({ name: "limit", kind: "GENERATION" });
    generate.mutate(
      {
        occasion,
        occasionText: occasionText || undefined,
        style: chosenStyle ?? undefined,
        mode,
        climate,
        temperatureC,
        period,
        requiredItemId: required?.id,
        note: note.trim() || undefined,
      },
      {
        onSuccess: (response) => {
          const first = response.outfits[0];
          if (!preview || !first) return router.replace(`/look/${response.generationId}`);
          // Com a prévia ligada: abre o look já em "Em você". Sem foto enviada,
          // a própria aba leva ao envio da foto.
          router.replace(`/look/${response.generationId}?look=${first.id}&view=tryon&autogen=1`);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "GENERATION_LIMIT_REACHED") {
            // O painel explica; a tela não precisa repetir o erro.
            generate.reset();
            openPaywall({ name: "limit", kind: "GENERATION" });
          }
        },
      },
    );
  };

  /** Atalho da etapa 2. Se der erro, o usuário cai na conferência, com a mensagem e o resumo. */
  const generateNow = () => {
    choose({ style: null });
    goTo("review");
    submit(null);
  };

  const gesture = <Stack.Screen options={{ gestureEnabled: leavesOnBack }} />;
  const occasionName = occasion ? occasionTitle({ occasion, occasionText }, 60) : "";
  const climateText = temperatureC === undefined ? CLIMATE_LABELS[climate] : `${temperatureC}°, ${CLIMATE_LABELS[climate].toLowerCase()}`;
  const whenText = `${PERIOD_LABELS[period]} · ${climateText}`;
  const styleText = style ? STYLE_LABELS[style] : `Meu estilo · ${LOOK_MODE_LABELS[mode]}`;

  if (generate.isError && isNetworkError(generate.error)) {
    return (
      <>
        {gesture}
        <OfflineScreen action="gerar looks" onRetry={() => submit()} />
      </>
    );
  }

  if (generate.isPending) {
    return (
      <Screen scroll={false}>
        {gesture}
        <LookLoading
          pieces={{ top: photosOf("TOP"), bottom: photosOf("BOTTOM"), footwear: photosOf("FOOTWEAR") }}
          summary={[occasionName, whenText, styleText, ...(requiredName ? [`com ${requiredName}`] : [])].join(" · ")}
        />
      </Screen>
    );
  }

  // Nenhum look ainda e falta peça de algum tipo: as perguntas daqui não dariam em nada.
  if (firstLook && generate.isIdle) return <Redirect href="/first-look" />;

  const continueLabel = editing ? "Salvar" : "Continuar";

  const footers: Record<Step, ReactNode> = {
    occasion: null,
    custom: (
      <Button
        testID="step-continue"
        label={continueLabel}
        disabled={draft.trim() === ""}
        onPress={() => {
          setOccasion("OTHER");
          setOccasionText(draft.trim());
          advance("when");
        }}
      />
    ),
    when: (
      <>
        <Button testID="step-continue" label={continueLabel} onPress={() => advance("style")} />
        {!editing && remaining !== 0 && <Button variant="text" testID="generate-now" label="Gerar agora, no meu estilo" onPress={generateNow} />}
      </>
    ),
    style: <Button testID="step-continue" label={continueLabel} onPress={() => advance("review")} />,
    review: (
      <>
        {generate.isError && (
          <InfoBox tone="error">
            {generate.error.message} A tentativa com erro não consome o seu limite.
          </InfoBox>
        )}
        <Button testID="generate-looks" label={generate.isError ? "Tentar de novo" : "Gerar looks"} onPress={() => submit()} />
        <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
          {remaining === null ? " " : `${remaining} de ${usage.data!.limit} gerações disponíveis neste mês`}
        </Text>
      </>
    ),
  };

  return (
    <Screen
      // Cada etapa começa do topo da rolagem.
      key={step}
      title={`Passo ${STEP_NUMBER[step]} de ${TOTAL_STEPS}`}
      centeredTitle
      leading="back"
      onLeading={goBack}
      subheader={<StepBars current={STEP_NUMBER[step]} />}
      footer={footers[step]}
    >
      {gesture}

      {step === "occasion" && (
        <>
          <Heading title={STEP_TITLE.occasion} subtitle="Toque em uma opção para continuar." />
          {remaining === 0 && <InfoBox tone="warning">Você já usou as {usage.data!.limit} gerações deste mês.</InfoBox>}
          {remaining === 0 && (
            <UpgradeHint onOpen={() => openPaywall({ name: "limit", kind: "GENERATION" })}>
              {`No Premium são ${PLAN_LIMITS.PREMIUM.generationsPerMonth} gerações de looks por mês.`}
            </UpgradeHint>
          )}
          {!editing && available.length > 0 && (
            <PieceChoice
              outlined
              testID="required-item-start"
              name={requiredName}
              photo={urls[thumbnailOf(required) ?? ""]}
              onPress={() => setPicking(true)}
              onClear={() => setRequiredItemId(null)}
            />
          )}
          <View style={styles.grid}>
            {OCCASIONS.filter((value) => value !== "OTHER").map((value) => (
              <View key={value} style={styles.half}>
                <Choice
                  testID={`occasion-${value}`}
                  icon={value}
                  label={OCCASION_LABELS[value]}
                  selected={occasion === value}
                  onPress={() => {
                    setOccasion(value);
                    setOccasionText("");
                    advance("when");
                  }}
                />
              </View>
            ))}
            <Pressable
              testID="occasion-OTHER"
              accessibilityRole="button"
              accessibilityState={{ selected: occasion === "OTHER" }}
              onPress={() => goTo("custom")}
              style={({ pressed }) => [styles.choice, styles.write, (pressed || occasion === "OTHER") && styles.choiceOn]}
            >
              <ChoiceIcon name="OTHER" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.choiceLabel}>Escrever a minha</Text>
                <Text numberOfLines={2} style={[typography.bodySm, { color: color.text.secondary }]}>
                  {occasion === "OTHER" ? occasionText : "Ex.: igreja, mas num estilo mais street"}
                </Text>
              </View>
            </Pressable>
          </View>
        </>
      )}

      {step === "custom" && (
        <>
          <Heading title={STEP_TITLE.custom} subtitle="Escreva do seu jeito. Pode dizer o lugar, quem vai estar e a impressão que quer causar." />
          <TextField
            testID="occasion-text"
            label="Sua ocasião"
            value={draft}
            onChangeText={setDraft}
            placeholder="Ex.: aniversário do meu pai, num sítio"
            maxLength={LIMITS.occasionTextMaxLength}
            autoFocus
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            style={{ minHeight: 112, textAlignVertical: "top" }}
          />
        </>
      )}

      {step === "when" && (
        <>
          <Heading
            title={STEP_TITLE.when}
            subtitle={forecast ? "Já marcamos o horário e o tempo de agora. Mude se for para outro momento." : "Já marcamos o horário de agora. Confira também o clima."}
          />
          <Text style={[styles.label, { marginTop: 8 }]}>Período</Text>
          <View style={styles.grid}>
            {PERIODS.map((value) => (
              <View key={value} style={styles.third}>
                <Choice centered testID={`period-${value}`} icon={value} label={PERIOD_LABELS[value]} selected={period === value} onPress={() => choose({ period: value })} />
              </View>
            ))}
          </View>
          <Text style={[styles.label, { marginTop: 8 }]}>Clima</Text>
          <View style={styles.grid}>
            {CLIMATES.map((value) => (
              <View key={value} style={styles.third}>
                <Choice centered testID={`climate-${value}`} icon={value} label={CLIMATE_LABELS[value]} selected={climate === value} onPress={() => choose({ climateChoice: value })} />
              </View>
            ))}
          </View>
          {forecast ? (
            <Text testID="climate-now" style={[typography.bodySm, { color: color.text.secondary }]}>
              {temperatureC === undefined ? `Você escolheu à mão. Agora faz ${forecast.temperatureC}°.` : `${forecast.temperatureC}° agora, pela sua localização.`}
            </Text>
          ) : weather.status === "prompt" ? (
            <Button variant="text" testID="climate-enable" label="Usar minha localização" onPress={() => void weather.enable()} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
          ) : null}
        </>
      )}

      {step === "style" && (
        <>
          <Heading title={STEP_TITLE.style} subtitle="Fique no seu ou teste outro só desta vez." />
          <View style={[styles.choice, styles.mine, style === null && styles.choiceOn]}>
            <Pressable testID="style-PROFILE" accessibilityRole="button" accessibilityState={{ selected: style === null }} onPress={() => choose({ style: null })} style={styles.mineHeader}>
              <ChoiceIcon name="PROFILE" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.choiceLabel, { fontSize: 16 }]}>Meu estilo</Text>
                <Text style={[typography.bodySm, { color: color.text.tertiary }]}>Segue o seu DNA de estilo</Text>
              </View>
            </Pressable>
            {style === null && (
              <>
                <Segmented testID="mode" value={mode} onChange={(value) => choose({ mode: value })} options={LOOK_MODES.map((value) => ({ value, label: LOOK_MODE_LABELS[value] }))} />
                <Text testID="mode-description" style={[typography.bodySm, { color: color.text.tertiary }]}>{LOOK_MODE_DESCRIPTIONS[mode]}</Text>
              </>
            )}
          </View>
          <Text style={[styles.label, { marginTop: 6 }]}>Ou experimente outro</Text>
          <View style={styles.pills}>
            {STYLES.map((value) => (
              <Pressable
                key={value}
                testID={`style-${value}`}
                accessibilityRole="button"
                accessibilityState={{ selected: style === value }}
                onPress={() => choose({ style: value })}
                style={[styles.choice, styles.pill, style === value && styles.choiceOn]}
              >
                <Text style={styles.choiceLabel}>{STYLE_LABELS[value]}</Text>
              </Pressable>
            ))}
          </View>
          {style && (
            <Text testID="style-description" style={[typography.bodySm, { color: color.text.secondary }]}>
              {STYLE_DESCRIPTIONS[style]}
            </Text>
          )}
        </>
      )}

      {step === "review" && (
        <>
          <Heading title={STEP_TITLE.review} subtitle="Toque em uma linha para mudar." />
          <Card>
            <SummaryRow testID="summary-occasion" label="Ocasião" value={occasionName} onPress={() => edit("occasion")} />
            <SummaryRow testID="summary-when" label="Quando" value={whenText} onPress={() => edit("when")} />
            <SummaryRow last testID="summary-style" label="Estilo" value={styleText} onPress={() => edit("style")} />
          </Card>
          <Text style={[styles.label, { marginTop: 8 }]}>
            Quer pedir algo a mais? <Text style={{ fontFamily: typography.bodyLg.fontFamily, color: color.text.secondary }}>(opcional)</Text>
          </Text>
          <Card>
            <PieceChoice
              testID="required-item"
              name={requiredName}
              photo={urls[thumbnailOf(required) ?? ""]}
              onPress={() => setPicking(true)}
              onClear={() => setRequiredItemId(null)}
            />
            <View style={styles.switchRow}>
              <Text style={[typography.bodyLg, { color: color.text.secondary, flex: 1 }]}>Ver o look em mim</Text>
              <Switch
                testID="preview-switch"
                accessibilityLabel="Ver o look em mim"
                value={preview}
                onValueChange={setPreviewChoice}
                trackColor={{ true: color.brand.primary, false: color.brand.secondary }}
              />
            </View>
          </Card>
          <TextField testID="note" label="Algo a considerar?" value={note} onChangeText={setNote} placeholder="Ex.: vou andar bastante" maxLength={LIMITS.noteMaxLength} returnKeyType="done" />
        </>
      )}

      <ItemPicker
        visible={picking}
        title="Qual peça você quer usar?"
        items={available}
        urls={urls}
        selectedId={required?.id ?? null}
        onSelect={(id) => {
          setRequiredItemId(id);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}

function StepBars({ current }: { current: number }) {
  return (
    <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: TOTAL_STEPS }, (_, i) => (
        <View key={i} style={[styles.bar, i < current && { backgroundColor: color.brand.primary }]} />
      ))}
    </View>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={{ gap: 8, marginBottom: 4 }}>
      <Text testID="step-title" accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>{title}</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{subtitle}</Text>
    </View>
  );
}

/**
 * Peça obrigatória do look: convida a escolher uma ou mostra a escolhida, com
 * a foto, e deixa trocar ou tirar.
 */
function PieceChoice({ name, photo, onPress, onClear, testID, outlined }: { name: string | null; photo?: string; onPress: () => void; onClear: () => void; testID: string; outlined?: boolean }) {
  return (
    <View style={[styles.piece, outlined ? [styles.choice, styles.pieceOutlined] : styles.divider, outlined && name !== null && styles.choiceOn]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={name ? `O look vai usar ${name}. Trocar a peça` : "Usar uma peça específica, opcional. Escolher"}
        onPress={onPress}
        style={styles.pieceMain}
      >
        {name ? (
          <Photo fit="contain" uri={photo} style={styles.pieceThumb} />
        ) : (
          <View style={[styles.pieceThumb, styles.pieceEmpty]}>
            <Text style={{ fontSize: 24, lineHeight: 28, color: color.brand.primary }}>+</Text>
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>{name ? "O look vai usar" : "Opcional"}</Text>
          <Text numberOfLines={2} style={styles.choiceLabel}>
            {name ?? "Usar uma peça específica"}
          </Text>
          {!name && outlined && (
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>Escolha uma peça e o look é montado em volta dela.</Text>
          )}
        </View>
        <Text style={[typography.button, { fontSize: 14, color: color.brand.primary }]}>{name ? "Trocar" : "Escolher"}</Text>
      </Pressable>
      {name && (
        <Pressable testID={`${testID}-clear`} accessibilityRole="button" accessibilityLabel={`Não usar ${name}`} hitSlop={8} onPress={onClear} style={styles.pieceClear}>
          <Text style={{ fontSize: 20, lineHeight: 22, color: color.text.secondary }}>×</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Cartão de escolha com ícone. */
function Choice({ icon, label, selected, onPress, testID, centered }: { icon: ChoiceIconName; label: string; selected: boolean; onPress: () => void; testID: string; centered?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, styles.card, centered && styles.cardCentered, (selected || pressed) && styles.choiceOn]}
    >
      <ChoiceIcon name={icon} />
      <Text style={styles.choiceLabel}>{label}</Text>
    </Pressable>
  );
}

function SummaryRow({ label, value, onPress, last, testID }: { label: string; value: string; onPress: () => void; last?: boolean; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Mudar`} onPress={onPress} style={[styles.summary, !last && styles.divider]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>{label}</Text>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>{value}</Text>
      </View>
      <Text style={[typography.button, { fontSize: 14, color: color.brand.primary }]}>Mudar</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: color.border.default },
  label: { ...typography.titleSection, color: color.text.primary },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5, rowGap: 10 },
  half: { width: "50%", paddingHorizontal: 5 },
  third: { width: "33.33%", paddingHorizontal: 5 },
  // A borda tem sempre 2 px, para o conteúdo não se mexer ao selecionar.
  choice: { borderRadius: radius.card, borderWidth: 2, borderColor: color.border.default, backgroundColor: color.background.surface },
  choiceOn: { borderColor: color.brand.primary, backgroundColor: color.surface.selected },
  choiceLabel: { ...typography.titleSection, fontSize: 15, color: color.text.primary },
  card: { minHeight: 88, paddingHorizontal: 14, paddingVertical: 12, justifyContent: "space-between", gap: 10 },
  cardCentered: { minHeight: 96, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  write: { flex: 1, marginHorizontal: 5, minHeight: 68, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { padding: 14, gap: 10 },
  mineHeader: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: 13, alignItems: "center", justifyContent: "center" },
  summary: { minHeight: 64, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.default },
  piece: { flexDirection: "row", alignItems: "center", gap: 4 },
  pieceOutlined: { paddingHorizontal: 12, paddingVertical: 10 },
  pieceMain: { flex: 1, minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  pieceThumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: color.background.surface },
  pieceEmpty: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.brand.secondary, alignItems: "center", justifyContent: "center" },
  pieceClear: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  switchRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12 },
});
