import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { requireAiConsent } from "@/lib/api";
import { loadPersonSample, samplesEnabled } from "@/lib/samples";
import { setTryonPhoto } from "@/lib/tryon-photo";
import type { PickedPhoto } from "@/lib/upload";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Tela 28 (Provador: enviar foto). A autorização vem desmarcada e os botões
// só liberam depois de marcada.

const GUIDANCE = ["Corpo inteiro, de frente, braços soltos", "Boa luz e fundo simples", "Só você na foto, com roupa mais justa"];

export default function TryonPhoto() {
  const params = useLocalSearchParams<{ lookId?: string; generationId?: string }>();
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<"camera" | "gallery" | "sample" | null>(null);
  const [error, setError] = useState<{ message: string; settings?: boolean } | null>(null);

  const proceed = (photo: PickedPhoto) => {
    setTryonPhoto(photo);
    router.push({ pathname: "/tryon/check", params });
  };

  const run = async (kind: "camera" | "gallery" | "sample", pick: () => Promise<PickedPhoto | null>) => {
    setError(null);
    setBusy(kind);
    try {
      await requireAiConsent();
      const photo = await pick();
      if (photo) proceed(photo);
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : "Algo deu errado. Tente de novo." });
    } finally {
      setBusy(null);
    }
  };

  const fromResult = (result: ImagePicker.ImagePickerResult): PickedPhoto | null => {
    const asset = result.canceled ? undefined : result.assets[0];
    return asset ? { uri: asset.uri, width: asset.width, height: asset.height, filename: asset.fileName } : null;
  };

  const takePhoto = () =>
    run("camera", async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError({ message: "O Vestory precisa da câmera para tirar a sua foto.", settings: true });
        return null;
      }
      return fromResult(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: false }));
    });

  const pick = () =>
    run("gallery", async () => fromResult(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false })));

  const locked = !consent || busy !== null;

  return (
    <Screen
      leading="back"
      onLeading={() => router.back()}
      footer={
        <>
          {error && (
            <View accessibilityRole="alert">
              <InfoBox tone="error">{error.message}</InfoBox>
              {error.settings && <Button variant="text" label="Abrir ajustes" onPress={() => Linking.openSettings()} />}
            </View>
          )}
          <Button testID="tryon-take-photo" label="Tirar foto" onPress={takePhoto} disabled={locked} loading={busy === "camera"} />
          <Button testID="tryon-pick-photo" variant="text" label="Escolher da galeria" onPress={pick} disabled={locked} loading={busy === "gallery"} />
          {samplesEnabled && (
            <Button testID="tryon-sample-photo" variant="text" label="Foto de exemplo" onPress={() => run("sample", loadPersonSample)} disabled={locked} loading={busy === "sample"} />
          )}
        </>
      }
    >
      <Text style={[typography.headingLg, { color: color.text.primary }]}>Veja o look em você</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Envie uma foto de corpo inteiro e mostramos uma prévia de cada look antes de você vestir.
      </Text>
      <View style={{ gap: 10 }}>
        {GUIDANCE.map((line) => (
          <View key={line} style={{ flexDirection: "row", gap: 10 }}>
            <Text style={[typography.bodyLg, { color: color.brand.primary }]}>✓</Text>
            <Text style={[typography.bodyLg, { color: color.text.primary, flex: 1 }]}>{line}</Text>
          </View>
        ))}
      </View>
      <InfoBox>
        Sua foto é privada. Ela é usada só para gerar as suas prévias e pode ser apagada a qualquer momento no perfil. Para gerar a prévia, ela é conferida pela IA da Anthropic e enviada, com as fotos das peças, à IA de imagem do Google.
      </InfoBox>
      <View style={styles.note}>
        <Text style={[typography.bodySm, { color: color.text.tertiary }]}>
          A prévia é uma simulação feita por IA. Ela mostra cores e proporções, mas não garante tamanho nem caimento.
        </Text>
      </View>
      <Pressable
        testID="tryon-consent"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: consent }}
        onPress={() => setConsent((c) => !c)}
        style={styles.consent}
      >
        <View style={[styles.box, consent && styles.boxChecked]}>
          {consent && <Text style={{ color: color.text.onPrimary, fontSize: 16, lineHeight: 18 }}>✓</Text>}
        </View>
        <Text style={[typography.bodyLg, { color: color.text.primary, flex: 1 }]}>
          Autorizo o envio da minha foto à Anthropic e ao Google para gerar prévias com IA
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, padding: 14 },
  consent: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 1.5, borderColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
  boxChecked: { backgroundColor: color.brand.primary },
});
