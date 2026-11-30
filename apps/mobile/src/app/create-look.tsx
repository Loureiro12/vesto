import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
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
  type Climate,
  type LookMode,
  type Occasion,
  type Period,
} from "@vesto/domain";
import { ApiError, useGenerateLooks, useGenerationUsage, useItems } from "@/lib/api";
import { Button, Card, Centered, Chip, InfoBox, OptionSheet, Row, Screen, Segmented } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Tela 19 (Criar look). Sem localização na POC, o clima é sempre manual.
// "Gerar prévia em mim" (provador) fica fora do escopo.

export default function CreateLook() {
  const items = useItems();
  const usage = useGenerationUsage();
  const generate = useGenerateLooks();

  const [occasion, setOccasion] = useState<Occasion | null>(null);
  const [mode, setMode] = useState<LookMode>("TRANSITION");
  const [climate, setClimate] = useState<Climate>("MILD");
  const [period, setPeriod] = useState<Period>("NIGHT");
  const [requiredItemId, setRequiredItemId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);

  const available = (items.data ?? []).filter(
    (i) => i.status === "READY" && i.availability === "AVAILABLE" && i.category !== "FULL_BODY",
  );
  const required = available.find((i) => i.id === requiredItemId);
  const remaining = usage.data ? Math.max(0, usage.data.limit - usage.data.used) : null;

  const submit = () => {
    if (!occasion) return;
    generate.mutate(
      { occasion, mode, climate, period, requiredItemId: required?.id, note: note.trim() || undefined },
      {
        onSuccess: (response) => router.replace(`/look/${response.generationId}`),
        onError: (error) => {
          if (error instanceof ApiError && error.code === "GENERATION_LIMIT_REACHED") router.replace("/limit");
        },
      },
    );
  };

  if (generate.isPending) {
    return (
      <Screen scroll={false}>
        <Centered>
          <ActivityIndicator size="large" color={color.brand.primary} />
          <Text testID="generating" style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Montando seus looks</Text>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>
            {occasion ? OCCASION_LABELS[occasion] : ""} · {PERIOD_LABELS[period]} · {CLIMATE_LABELS[climate]}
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
            disabled={!occasion || remaining === 0}
          />
          <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
            {remaining === null
              ? " "
              : `${remaining} de ${LIMITS.generationsPerMonth} gerações disponíveis neste mês`}
          </Text>
        </>
      }
    >
      <Text style={[typography.titleSection, styles.label]}>Qual é a ocasião?</Text>
      <View style={styles.grid}>
        {OCCASIONS.map((value) => (
          <View key={value} style={styles.cell}>
            <Chip block testID={`occasion-${value}`} label={OCCASION_LABELS[value]} selected={occasion === value} onPress={() => setOccasion(value)} />
          </View>
        ))}
      </View>

      <Text style={[typography.titleSection, styles.label]}>Como você quer se vestir?</Text>
      <Segmented value={mode} onChange={setMode} options={LOOK_MODES.map((value) => ({ value, label: LOOK_MODE_LABELS[value] }))} />

      <Text style={[typography.titleSection, styles.label]}>Clima</Text>
      <Segmented testID="climate" value={climate} onChange={setClimate} options={CLIMATES.map((value) => ({ value, label: CLIMATE_LABELS[value] }))} />

      <Text style={[typography.titleSection, styles.label]}>Período</Text>
      <Segmented value={period} onChange={setPeriod} options={PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] }))} />

      <Card>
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
  input: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: color.border.input, backgroundColor: color.background.surface, paddingHorizontal: 14, color: color.text.primary },
});
