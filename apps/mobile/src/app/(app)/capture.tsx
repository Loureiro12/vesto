import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { createManualItem, requireAiConsent, useItems, usePlanUsage } from "@/lib/api";
import { setCaptureOrigin, type CaptureParams } from "@/lib/resume-look";
import { loadSamples, samplesEnabled } from "@/lib/samples";
import { addPhotos, replacePhoto, type PickedPhoto } from "@/lib/upload";
import { Button, Screen } from "@/ui/kit";
import { OfflineScreen } from "@/ui/offline";
import { color, radius, typography } from "@/ui/theme";

// Tela 14 (Captura de peça). A POC usa a câmera e a galeria do sistema no
// lugar do visor próprio do design; o restante do fluxo é o mesmo.

type TipIconName = "single" | "frame" | "background" | "light";

const TIPS: { icon: TipIconName; title: string; detail: string }[] = [
  { icon: "single", title: "Uma peça por foto", detail: "Sem outras roupas ou objetos por perto." },
  { icon: "frame", title: "A peça inteira e aberta", detail: "Estique sobre a cama ou a mesa, ou pendure no cabide." },
  { icon: "background", title: "Fundo liso", detail: "De preferência de cor diferente da peça." },
  { icon: "light", title: "Boa luz", detail: "Perto da janela, sem flash e sem sombra forte." },
];

const STROKE = { stroke: color.dark.text, strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;

/** Ícones de traço das dicas, no mesmo padrão da barra inferior (24 px). */
function TipIcon({ name }: { name: TipIconName }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      {name === "single" && <Path d="M8.5 4 4 6.500l1.500 3.500L7.500 9v11h9V9l2 1 1.500-3.500L15.500 4a3.500 3.500 0 0 1-7 0Z" {...STROKE} />}
      {name === "frame" && <Path d="M4 8.500V5.500A1.500 1.500 0 0 1 5.500 4h3M15.500 4h3A1.500 1.500 0 0 1 20 5.500v3M20 15.500v3a1.500 1.500 0 0 1-1.500 1.500h-3M8.500 20h-3A1.500 1.500 0 0 1 4 18.500v-3" {...STROKE} />}
      {name === "background" && (
        <>
          <Rect x={4} y={4} width={16} height={16} rx={3} {...STROKE} />
          <Path d="M9 12.500l2.200 2.200L15.500 10" {...STROKE} />
        </>
      )}
      {name === "light" && (
        <>
          <Circle cx={12} cy={12} r={3.6} {...STROKE} />
          <Path d="M12 3.500v2M12 18.500v2M3.500 12h2M18.500 12h2M6 6l1.400 1.400M16.600 16.600 18 18M18 6l-1.400 1.400M7.400 16.600 6 18" {...STROKE} />
        </>
      )}
    </Svg>
  );
}

/** Exemplo de enquadramento: a peça aberta, sozinha, dentro da moldura. */
function GuideIllustration() {
  return (
    <View style={styles.illustration} accessibilityRole="image" accessibilityLabel="Exemplo: uma camisa aberta, sozinha, centralizada na foto">
      <Svg width={80} height={80} viewBox="0 0 96 96">
        <Path
          d="M36 14 16 24l7 16 9-4v44h32V36l9 4 7-16-20-10a12 12 0 0 1-24 0Z"
          fill={color.dark.text}
          fillOpacity={0.12}
          stroke={color.dark.text}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        <Path d="M48 30v50" stroke={color.dark.text} strokeOpacity={0.45} strokeWidth={1.6} strokeDasharray="2 5" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

type Busy = "camera" | "gallery" | "samples" | "manual" | null;

export default function Capture() {
  // De onde veio: depois do cadastro, volta para lá. Com `replace`, a foto
  // troca a de exemplo de uma peça que já está no guarda-roupa.
  const { look, first, replace, from } = useLocalSearchParams<CaptureParams>();
  useEffect(() => setCaptureOrigin({ look, first, replace, from }), [look, first, replace, from]);
  const items = useItems();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<{ message: string; settings?: boolean } | null>(null);
  const [offline, setOffline] = useState(false);
  // Quantas fotos estão sendo enviadas. Enquanto houver, a tela inteira vira
  // espera: quem volta da câmera não revê os botões antes de ir às pendências.
  const [sending, setSending] = useState(0);
  const count = items.data?.length ?? 0;
  // O plano Grátis tem teto de peças; no Premium sempre há espaço.
  const itemLimit = usePlanUsage().data?.limits.items ?? null;
  const remaining = replace ? 1 : itemLimit === null ? Infinity : Math.max(0, itemLimit - count);

  const run = async (kind: Exclude<Busy, null>, action: () => Promise<void>) => {
    setError(null);
    setBusy(kind);
    try {
      // A foto vai para análise por IA; preencher à mão, não.
      if (kind !== "manual") await requireAiConsent();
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
      if (replace) await replacePhoto(replace, photos[0]!);
      else await addPhotos(photos);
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
        allowsMultipleSelection: !replace,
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
      title={replace ? "Foto da sua peça" : "Nova peça"}
      leading="close"
      onLeading={() => router.back()}
      trailing={
        !replace && <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>
          {itemLimit === null ? `${count} ${count === 1 ? "peça" : "peças"}` : `${count} de ${itemLimit}`}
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
          {!replace && <Button testID="manual-item" label="Preencher à mão, sem foto" onPress={manual} loading={busy === "manual"} disabled={busy !== null || remaining === 0} style={styles.ghost} variant="primary" />}
        </>
      }
    >
      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
        <GuideIllustration />
        <Text style={[typography.titleSection, { color: color.dark.text, textAlign: "center" }]}>Como tirar uma boa foto</Text>
        <View style={{ gap: 12 }}>
          {TIPS.map((tip) => (
            <View key={tip.title} style={styles.tip}>
              <View style={styles.tipIcon}>
                <TipIcon name={tip.icon} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={[typography.bodyMd, styles.tipTitle]}>{tip.title}</Text>
                <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>{tip.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      {remaining === 0 && (
        <>
          <Text style={[typography.bodyMd, styles.message]}>
            Você chegou ao limite de {itemLimit} peças do plano Grátis. No Premium não há limite de peças.
          </Text>
          <Button testID="capture-upgrade" variant="secondary" label="Conhecer o Premium" onPress={() => router.push("/plans")} />
        </>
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
  panel: { flex: 1, backgroundColor: color.dark.surface, borderRadius: radius.sheet },
  panelContent: { flexGrow: 1, justifyContent: "center", gap: 16, padding: 20 },
  illustration: { alignSelf: "center", width: 108, height: 108, alignItems: "center", justifyContent: "center", borderRadius: radius.control, borderWidth: 2, borderStyle: "dashed", borderColor: color.dark.textMuted },
  tip: { flexDirection: "row", alignItems: "center", gap: 12 },
  tipIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: color.dark.background },
  tipTitle: { color: color.dark.text, fontFamily: typography.button.fontFamily },
  message: { color: "#F2C9C0", textAlign: "center" },
  light: { backgroundColor: color.dark.text, borderColor: color.dark.text },
  outline: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: color.dark.textMuted, minHeight: 52 },
  ghost: { backgroundColor: "transparent", minHeight: 44 },
});
