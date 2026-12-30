import { router } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useDeleteTryonData, usePreviewUsage, useSignedUrls, useTryonProfile, useUpdateTryonSettings, type TryonProfile } from "@/lib/api";
import { Button, Card, InfoBox, Photo, Row, Screen } from "@/ui/kit";
import { openCredits } from "@/ui/paywall-host";
import { color, typography } from "@/ui/theme";
import { Private } from "@/ui/private";

// Tela 32 (Medidas e foto do provador).

export default function TryonManage() {
  const profile = useTryonProfile();
  const usage = usePreviewUsage();
  const remove = useDeleteTryonData();
  const settings = useUpdateTryonSettings();
  const path = profile.data?.photo_path;
  const urls = useSignedUrls([path], profile.data?.updated_at);

  const confirmDelete = () =>
    Alert.alert("Apagar foto e prévias?", "A sua foto e todas as prévias geradas são apagadas. Os looks continuam salvos.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Apagar", style: "destructive", onPress: () => remove.mutate(undefined, { onSuccess: () => router.back() }) },
    ]);

  return (
    <Screen
      title="Medidas e foto"
      leading="back"
      onLeading={() => router.back()}
      footer={
        path ? (
          <>
            {remove.isError && <InfoBox tone="error">{remove.error.message}</InfoBox>}
            <Button variant="secondary" testID="tryon-replace" label="Trocar foto" onPress={() => router.push("/tryon/photo")} disabled={remove.isPending} />
            <Button variant="danger" testID="tryon-delete" label="Apagar foto e todas as prévias" onPress={confirmDelete} loading={remove.isPending} />
          </>
        ) : (
          <Button label="Enviar foto" onPress={() => router.push("/tryon/photo")} />
        )
      }
    >
      {path ? (
        <>
          <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
            <Photo isPrivate loader fit="contain" uri={urls[path]} label="Sua foto do provador" style={styles.thumb} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text testID="tryon-photo-status" style={[typography.titleSection, { color: color.text.primary }]}>Foto enviada</Text>
              <Text style={[typography.bodySm, { color: color.text.secondary }]}>Privada. Usada só para gerar as suas prévias.</Text>
            </View>
          </View>
          <Card>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.bodyLg, { color: color.text.primary }]}>Prévia automática</Text>
                <Text style={[typography.bodySm, { color: color.text.secondary }]}>Gerar a prévia em todo look novo</Text>
              </View>
              <Switch
                testID="tryon-auto-preview"
                accessibilityLabel="Prévia automática"
                value={profile.data?.auto_preview ?? false}
                onValueChange={(auto_preview) => settings.mutate({ auto_preview })}
                trackColor={{ true: color.brand.primary, false: color.brand.secondary }}
              />
            </View>
            <Row
              label={usage.data?.plan === "PREMIUM" ? "Prévias neste mês" : "Prévias para experimentar"}
              value={usage.data ? `${usage.data.used} de ${usage.data.limit}` : "…"}
            />
            <Row last label="Créditos do provador" value={usage.data ? String(usage.data.credits) : "…"} onPress={openCredits} />
          </Card>
        </>
      ) : (
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          {profile.isPending ? "Carregando…" : "Você ainda não enviou uma foto. Com ela, dá para ver cada look em você antes de vestir."}
        </Text>
      )}
      {!profile.isPending && <Measures key={profile.data?.updated_at ?? "new"} profile={profile.data ?? null} />}
    </Screen>
  );
}

type MeasureKey = "height_cm" | "weight_kg" | "shirt_size" | "pants_size" | "shoe_size";
const FIELDS: { key: MeasureKey; label: string; placeholder: string; numeric: boolean }[] = [
  { key: "height_cm", label: "Altura (cm)", placeholder: "178", numeric: true },
  { key: "weight_kg", label: "Peso (kg)", placeholder: "76", numeric: true },
  { key: "shirt_size", label: "Camisa", placeholder: "M", numeric: false },
  { key: "pants_size", label: "Calça", placeholder: "42", numeric: false },
  { key: "shoe_size", label: "Calçado", placeholder: "41", numeric: false },
];

/** Medidas opcionais: servem para conforto e caimento, nunca para avaliar o corpo. */
function Measures({ profile }: { profile: TryonProfile | null }) {
  const settings = useUpdateTryonSettings();
  const [values, setValues] = useState<Record<MeasureKey, string>>(() =>
    Object.fromEntries(FIELDS.map((f) => [f.key, profile?.[f.key] == null ? "" : String(profile[f.key])])) as Record<MeasureKey, string>,
  );
  const [message, setMessage] = useState<{ tone: "neutral" | "error"; text: string } | null>(null);

  const save = () => {
    const height = values.height_cm ? Number(values.height_cm) : null;
    const weight = values.weight_kg ? Number(values.weight_kg) : null;
    if (height !== null && !(height >= 120 && height <= 230)) return setMessage({ tone: "error", text: "A altura deve ficar entre 120 e 230 cm." });
    if (weight !== null && !(weight >= 35 && weight <= 250)) return setMessage({ tone: "error", text: "O peso deve ficar entre 35 e 250 kg." });
    settings.mutate(
      {
        height_cm: height,
        weight_kg: weight,
        shirt_size: values.shirt_size.trim() || null,
        pants_size: values.pants_size.trim() || null,
        shoe_size: values.shoe_size.trim() || null,
      },
      {
        onSuccess: () => setMessage({ tone: "neutral", text: "Medidas salvas." }),
        onError: (e) => setMessage({ tone: "error", text: e.message }),
      },
    );
  };

  return (
    <>
      <Text style={[typography.titleSection, { color: color.text.primary, marginTop: 8 }]}>
        Medidas e tamanhos <Text style={{ fontFamily: typography.bodyLg.fontFamily, color: color.text.secondary }}>(opcional)</Text>
      </Text>
      <Card>
        {FIELDS.map((field, index) => (
          <View key={field.key} style={[styles.switchRow, index === FIELDS.length - 1 && { borderBottomWidth: 0 }]}>
            <Text style={[typography.bodyLg, { color: color.text.secondary, flex: 1 }]}>{field.label}</Text>
            <Private>
              <TextInput
                testID={`measure-${field.key}`}
                accessibilityLabel={field.label}
                value={values[field.key]}
                onChangeText={(text) => {
                  setMessage(null);
                  setValues((v) => ({ ...v, [field.key]: field.numeric ? text.replace(/[^0-9]/g, "") : text }));
                }}
                placeholder={field.placeholder}
                placeholderTextColor={color.text.secondary}
                keyboardType={field.numeric ? "number-pad" : "default"}
                maxLength={field.numeric ? 3 : 6}
                style={[typography.bodyLg, styles.measureInput]}
              />
            </Private>
          </View>
        ))}
      </Card>
      {message && <InfoBox tone={message.tone}>{message.text}</InfoBox>}
      <Button variant="secondary" testID="measures-save" label="Salvar medidas" onPress={save} loading={settings.isPending} />
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        Esses dados servem para conforto e caimento. Nunca para julgar o seu corpo.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.default },
  measureInput: { minWidth: 90, textAlign: "right", color: color.text.primary, fontFamily: typography.titleSection.fontFamily, paddingVertical: 8 },
  thumb: { width: 96, height: 128, borderRadius: 14 },
});
