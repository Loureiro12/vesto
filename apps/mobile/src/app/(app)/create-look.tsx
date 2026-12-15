import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import {
  CLIMATES,
  CLIMATE_LABELS,
  LIMITS,
  LOOK_MODES,
  LOOK_MODE_LABELS,
  OCCASIONS,
  OCCASION_LABELS,
  PERIODS,
  PERIOD_LABELS,
  STYLES,
  STYLE_DESCRIPTIONS,
  STYLE_LABELS,
  occasionTitle,
  type Climate,
  type LookMode,
  type Occasion,
  type Period,
  type Style,
} from "@vesto/domain";
import { ApiError, isNetworkError, useGenerateLooks, useGenerationUsage, useItems, useTryonProfile } from "@/lib/api";
import { useWeather } from "@/lib/weather";
import { OfflineScreen } from "@/ui/offline";
import { Button, Card, Centered, Chip, InfoBox, OptionSheet, Row, Screen, Segmented } from "@/ui/kit";
import { TextField } from "@/ui/forms";
import { TourHint } from "@/ui/tour";
import { color, radius, typography } from "@/ui/theme";

// Tela 19 (Criar look). Com a localização permitida, o clima vem preenchido
// pela temperatura do momento; a escolha manual continua valendo sempre.

export default function CreateLook() {
  const items = useItems();
  const usage = useGenerationUsage();
  const generate = useGenerateLooks();

  const [occasion, setOccasion] = useState<Occasion | null>(null);
  // Só vale com "Outra"; fica guardado se o usuário passar por outro chip.
  const [occasionText, setOccasionText] = useState("");
  const customOccasion = occasion === "OTHER" ? occasionText.trim() : "";
  const ready = occasion !== null && (occasion !== "OTHER" || customOccasion.length > 0);
  // null: segue o estilo do perfil, com o modo escolhido.
  const [style, setStyle] = useState<Style | null>(null);
  const params = useLocalSearchParams<{ mode?: string; requiredItemId?: string }>();
  const tryon = useTryonProfile();
  const [mode, setMode] = useState<LookMode>(LOOK_MODES.find((m) => m === params.mode) ?? "TRANSITION");
  // null segue a preferência "Prévia automática" do perfil até o usuário mexer.
  const [previewChoice, setPreviewChoice] = useState<boolean | null>(null);
  const preview = previewChoice ?? tryon.data?.auto_preview ?? false;
  const weather = useWeather();
  const forecast = weather.status === "ready" ? weather.weather : null;
  // null: segue o clima automático (ou "ameno" sem localização).
  const [climateChoice, setClimateChoice] = useState<Climate | null>(null);
  const climate = climateChoice ?? forecast?.climate ?? "MILD";
  // A temperatura só acompanha o pedido enquanto o clima for o medido.
  const temperatureC = forecast && climate === forecast.climate ? forecast.temperatureC : undefined;
  const [period, setPeriod] = useState<Period>("NIGHT");
  const [requiredItemId, setRequiredItemId] = useState<string | null>(params.requiredItemId ?? null);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);

  const available = (items.data ?? []).filter(
    (i) => i.status === "READY" && i.availability === "AVAILABLE" && i.category !== "FULL_BODY",
  );
  const required = available.find((i) => i.id === requiredItemId);
  const remaining = usage.data ? Math.max(0, usage.data.limit - usage.data.used) : null;

  const submit = () => {
    if (!occasion || !ready) return;
    generate.mutate(
      {
        occasion,
        occasionText: customOccasion || undefined,
        style: style ?? undefined,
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
          if (error instanceof ApiError && error.code === "GENERATION_LIMIT_REACHED") router.replace("/limit");
        },
      },
    );
  };

  if (generate.isError && isNetworkError(generate.error)) {
    return <OfflineScreen action="gerar looks" onRetry={submit} />;
  }

  if (generate.isPending) {
    return (
      <Screen scroll={false}>
        <Centered>
          <ActivityIndicator size="large" color={color.brand.primary} />
          <Text testID="generating" style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Montando seus looks</Text>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>
            {occasion ? occasionTitle({ occasion, occasionText: customOccasion }, 60) : ""}{style ? ` · ${STYLE_LABELS[style]}` : ""} · {PERIOD_LABELS[period]} · {temperatureC === undefined ? CLIMATE_LABELS[climate] : `${temperatureC}°`}
            {"\n"}Só com as peças do seu guarda-roupa. Leva alguns segundos.
          </Text>
        </Centered>
      </Screen>
    );
  }

  return (
    <Screen
      title="Criar look"
      leading="back"
      onLeading={() => router.back()}
      footer={
        <>
          {generate.isError && (
            <InfoBox tone="error">
              {generate.error.message} A tentativa com erro não consome o seu limite.
            </InfoBox>
          )}
          <Button
            testID="generate-looks"
            label={generate.isError ? "Tentar de novo" : "Gerar looks"}
            onPress={submit}
            disabled={!ready || remaining === 0}
          />
          <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
            {remaining === null
              ? " "
              : `${remaining} de ${LIMITS.generationsPerMonth} gerações disponíveis neste mês`}
          </Text>
        </>
      }
    >
      <TourHint>
        Escolha a ocasião, ou toque em “Outra” e escreva a sua, e confira clima e período. O app devolve até três looks com as suas peças, no seu estilo ou no tipo de look que você escolher.
      </TourHint>
      <Text style={[typography.titleSection, styles.label]}>Qual é a ocasião?</Text>
      <View style={styles.grid}>
        {OCCASIONS.map((value) => (
          <View key={value} style={styles.cell}>
            <Chip block testID={`occasion-${value}`} label={OCCASION_LABELS[value]} selected={occasion === value} onPress={() => setOccasion(value)} />
          </View>
        ))}
      </View>

      {occasion === "OTHER" && (
        <TextField
          testID="occasion-text"
          label="Conte a ocasião"
          value={occasionText}
          onChangeText={setOccasionText}
          placeholder="Ex.: vou para a igreja, mas quero algo mais street"
          maxLength={LIMITS.occasionTextMaxLength}
          autoFocus={occasionText === ""}
          multiline
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
        />
      )}

      <Text style={[typography.titleSection, styles.label]}>Que tipo de look você quer?</Text>
      <View style={styles.styles}>
        <Chip testID="style-PROFILE" label="Meu estilo" selected={style === null} onPress={() => setStyle(null)} />
        {STYLES.map((value) => (
          <Chip key={value} testID={`style-${value}`} label={STYLE_LABELS[value]} selected={style === value} onPress={() => setStyle(value)} />
        ))}
      </View>
      {style ? (
        <Text testID="style-description" style={[typography.bodySm, { color: color.text.secondary }]}>
          {STYLE_DESCRIPTIONS[style]}
        </Text>
      ) : (
        <Segmented testID="mode" value={mode} onChange={setMode} options={LOOK_MODES.map((value) => ({ value, label: LOOK_MODE_LABELS[value] }))} />
      )}

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: -4 }}>
        <Text style={[typography.titleSection, styles.label, { marginBottom: 0 }]}>Clima</Text>
        {forecast ? (
          <Text testID="climate-now" style={[typography.bodySm, { color: color.text.secondary }]}>
            {forecast.temperatureC}° agora
          </Text>
        ) : weather.status === "prompt" ? (
          <Button variant="text" testID="climate-enable" label="Usar minha localização" onPress={() => void weather.enable()} style={{ minHeight: 32, paddingHorizontal: 0 }} />
        ) : null}
      </View>
      <Segmented testID="climate" value={climate} onChange={setClimateChoice} options={CLIMATES.map((value) => ({ value, label: CLIMATE_LABELS[value] }))} />

      <Text style={[typography.titleSection, styles.label]}>Período</Text>
      <Segmented value={period} onChange={setPeriod} options={PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] }))} />

      <Card>
        <View style={styles.switchRow}>
          <Text style={[typography.bodyLg, { color: color.text.secondary, flex: 1 }]}>Gerar prévia em mim</Text>
          <Switch
            testID="preview-switch"
            accessibilityLabel="Gerar prévia em mim"
            value={preview}
            onValueChange={setPreviewChoice}
            trackColor={{ true: color.brand.primary, false: color.brand.secondary }}
          />
        </View>
        <Row last testID="required-item" label="Peça obrigatória" value={required?.name ?? "Escolher"} onPress={() => setPicking(true)} />
      </Card>

      <Text style={[typography.titleSection, styles.label]}>
        Algo a considerar? <Text style={{ fontFamily: typography.bodyLg.fontFamily, color: color.text.secondary }}>(opcional)</Text>
      </Text>
      <TextInput
        testID="note"
        accessibilityLabel="Algo a considerar, opcional"
        value={note}
        onChangeText={setNote}
        placeholder="Ex.: vou andar bastante"
        placeholderTextColor={color.text.secondary}
        maxLength={LIMITS.noteMaxLength}
        style={[typography.bodyLg, styles.input]}
      />

      <OptionSheet
        visible={picking}
        title="Peça obrigatória"
        selected={required ? [required.id] : ["NONE"]}
        options={[{ value: "NONE", label: "Nenhuma" }, ...available.map((i) => ({ value: i.id, label: i.name ?? "Peça" }))]}
        onSelect={(value: string) => {
          setRequiredItemId(value === "NONE" ? null : value);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: color.text.primary, fontSize: 15, marginBottom: -4 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, rowGap: 8 },
  cell: { width: "33.33%", paddingHorizontal: 4 },
  styles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  switchRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.default },
  input: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: color.border.input, backgroundColor: color.background.surface, paddingHorizontal: 14, color: color.text.primary },
});
