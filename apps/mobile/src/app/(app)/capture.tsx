import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { LIMITS } from "@vesto/domain";
import { createManualItem, useItems } from "@/lib/api";
import { loadSamples, samplesEnabled } from "@/lib/samples";
import { addPhotos, type PickedPhoto } from "@/lib/upload";
import { Button, Screen } from "@/ui/kit";
import { OfflineScreen } from "@/ui/offline";
import { color, radius, typography } from "@/ui/theme";

// Tela 14 (Captura de peça). A POC usa a câmera e a galeria do sistema no
// lugar do visor próprio do design; o restante do fluxo é o mesmo.

type Busy = "camera" | "gallery" | "samples" | "manual" | null;

export default function Capture() {
  const items = useItems();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<{ message: string; settings?: boolean } | null>(null);
  const [offline, setOffline] = useState(false);
  // Quantas fotos estão sendo enviadas. Enquanto houver, a tela inteira vira
  // espera: quem volta da câmera não revê os botões antes de ir às pendências.
  const [sending, setSending] = useState(0);
  const count = items.data?.length ?? 0;
  // Sem limite de peças, sempre há espaço.
  const remaining = LIMITS.items === null ? Infinity : Math.max(0, LIMITS.items - count);

  const run = async (kind: Exclude<Busy, null>, action: () => Promise<void>) => {
    setError(null);
    setBusy(kind);
    try {
      await action();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Algo deu errado. Tente de novo.";
      if (/network request failed|failed to fetch/i.test(message)) setOffline(true);
      else setError({ message });
    } finally {
      setBusy(null);
    }
  };

  const send = async (photos: PickedPhoto[]) => {
    if (photos.length === 0) return;
    setSending(photos.length);
    try {
      await addPhotos(photos);
      // Sem voltar o estado: a espera fica na tela até a troca de rota terminar.
      router.replace("/pending");
    } catch (e) {
      setSending(0);
      throw e;
    }
  };

  const fromAssets = (assets: ImagePicker.ImagePickerAsset[]): PickedPhoto[] =>
    assets.map((a) => ({ uri: a.uri, width: a.width, height: a.height, filename: a.fileName }));

  const takePhoto = () =>
    run("camera", async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError({ message: "O Vestory precisa da câmera para fotografar suas peças.", settings: true });
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: false });
      if (!result.canceled) await send(fromAssets(result.assets));
    });

  const pickFromGallery = () =>
    run("gallery", async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: Math.min(10, remaining),
        quality: 1,
        exif: false,
      });
      if (!result.canceled) await send(fromAssets(result.assets));
    });

  const useSamples = () => run("samples", async () => send((await loadSamples()).slice(0, remaining)));

  const manual = () =>
    run("manual", async () => {
      const id = await createManualItem();
      router.replace(`/review/${id}`);
    });

  if (offline) return <OfflineScreen action="cadastrar peças" onRetry={() => setOffline(false)} />;

  if (sending > 0) {
    const title = sending === 1 ? "Enviando sua foto" : `Enviando ${sending} fotos`;
    return (
      <Screen dark scroll={false}>
        <View testID="capture-sending" accessibilityRole="progressbar" accessibilityLabel={title} style={styles.sending}>
          <ActivityIndicator size="large" color={color.dark.text} />
          <Text style={[typography.titleSection, { color: color.dark.text, textAlign: "center" }]}>{title}</Text>
          <Text style={[typography.bodyMd, { color: color.dark.textMuted, textAlign: "center" }]}>
            Em instantes você acompanha o processamento.
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      dark
      centeredTitle
      title="Nova peça"
      leading="close"
      onLeading={() => router.back()}
      trailing={
        <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>
          {LIMITS.items === null ? `${count} ${count === 1 ? "peça" : "peças"}` : `${count} de ${LIMITS.items}`}
        </Text>
      }
      scroll={false}
      footer={
        <>
          <Button testID="take-photo" label="Tirar foto" onPress={takePhoto} loading={busy === "camera"} disabled={busy !== null || remaining === 0} style={styles.light} variant="secondary" />
          <Button testID="pick-gallery" label="Escolher da galeria" onPress={pickFromGallery} loading={busy === "gallery"} disabled={busy !== null || remaining === 0} style={styles.outline} variant="primary" />
          {samplesEnabled && (
            <Button testID="use-samples" label="Fotos de exemplo" onPress={useSamples} loading={busy === "samples"} disabled={busy !== null || remaining === 0} style={styles.outline} variant="primary" />
          )}
          <Button testID="manual-item" label="Preencher à mão, sem foto" onPress={manual} loading={busy === "manual"} disabled={busy !== null || remaining === 0} style={styles.ghost} variant="primary" />
        </>
      }
    >
      <View style={styles.viewfinder}>
        <View style={styles.guide} />
        <View style={styles.hint}>
          <Text style={[typography.bodySm, { color: color.dark.text, textAlign: "center" }]}>
            Uma peça por foto, em superfície plana ou no cabide. Fundo liso ajuda.
          </Text>
        </View>
      </View>
      {remaining === 0 && (
        <Text style={[typography.bodyMd, styles.message]}>Você chegou ao limite de {LIMITS.items} peças. Exclua uma para cadastrar outra.</Text>
      )}
      {error && (
        <View accessibilityRole="alert" style={{ gap: 4 }}>
          <Text style={[typography.bodyMd, styles.message]}>{error.message}</Text>
          {error.settings && <Button variant="primary" style={styles.ghost} label="Abrir ajustes" onPress={() => Linking.openSettings()} />}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sending: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 24 },
  viewfinder: { flex: 1, backgroundColor: color.dark.surface, borderRadius: radius.sheet, alignItems: "center", justifyContent: "center", padding: 16 },
  guide: { width: "70%", aspectRatio: 260 / 320, borderRadius: radius.control, borderWidth: 2, borderStyle: "dashed", borderColor: color.dark.textMuted },
  hint: { position: "absolute", left: 16, right: 16, bottom: 16, backgroundColor: color.dark.background, borderRadius: radius.segment, padding: 12 },
  message: { color: "#F2C9C0", textAlign: "center" },
  light: { backgroundColor: color.dark.text, borderColor: color.dark.text },
  outline: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: color.dark.textMuted, minHeight: 52 },
  ghost: { backgroundColor: "transparent", minHeight: 44 },
});
