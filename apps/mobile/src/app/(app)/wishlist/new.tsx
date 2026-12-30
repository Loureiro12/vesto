import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { blockedByLimit } from "@/lib/paywall";
import { WISH_LIMITS, normalizeProductUrl } from "@vesto/domain";
import { requireAiConsent, useAddWish, usePlanUsage } from "@/lib/api";
import { loadSamples, samplesEnabled } from "@/lib/samples";
import { normalize, type PickedPhoto } from "@/lib/upload";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Photo, Screen } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Novo desejo: foto ou print, descrição e link da loja. Basta um dos três;
// quanto mais o usuário informa, mais precisa fica a leitura da peça.

export default function NewWish() {
  const add = useAddWish();
  const usage = usePlanUsage();
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  const fromAsset = (asset: ImagePicker.ImagePickerAsset | undefined) => {
    if (asset) setPhoto({ uri: asset.uri, width: asset.width, height: asset.height, filename: asset.fileName });
  };
  const fromLibrary = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    fromAsset(result.canceled ? undefined : result.assets[0]);
  };
  const fromCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Câmera", "Permita o acesso à câmera nos Ajustes para fotografar a peça, ou escolha uma imagem da galeria.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    fromAsset(result.canceled ? undefined : result.assets[0]);
  };

  const text = description.trim();
  const hasLink = link.trim().length > 0;
  const canSubmit = photo !== null || text.length >= 3 || hasLink;
  const busy = preparing || add.isPending;

  const submit = async () => {
    setError(null);
    setLinkError(null);
    const productUrl = hasLink ? normalizeProductUrl(link) : null;
    if (hasLink && !productUrl) {
      setLinkError("Este link não parece o endereço de uma loja. Confira e cole de novo.");
      return;
    }
    // Sem análises no mês, avisa antes de salvar: o que foi preenchido continua na tela.
    if (blockedByLimit(usage.data, "WISH_ANALYSIS")) return;
    setPreparing(true);
    try {
      await requireAiConsent();
      const bytes = photo ? await new File(await normalize(photo)).arrayBuffer() : undefined;
      const id = await add.mutateAsync({ bytes, filename: photo?.filename, description: text || undefined, productUrl: productUrl ?? undefined });
      router.replace(`/wishlist/${id}`);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Não foi possível salvar o desejo. Tente de novo.");
    } finally {
      setPreparing(false);
    }
  };

  return (
    <Screen
      title="Nova peça desejada"
      leading="close"
      onLeading={() => router.back()}
      footer={<Button testID="wish-submit" label="Analisar peça" disabled={!canSubmit} loading={busy} onPress={submit} />}
    >
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Mostre ou conte qual peça você quer comprar. Basta preencher um dos campos; com mais de um, a análise fica mais precisa.
      </Text>

      <View style={{ gap: 10 }}>
        <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>Foto ou print da peça</Text>
        {photo ? (
          <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
            <Photo uri={photo.uri} style={{ width: 96, height: 120, borderRadius: radius.tile }} label="Foto escolhida" />
            <View style={{ flex: 1, gap: 10 }}>
              <LinkAction label="Trocar imagem" onPress={fromLibrary} />
              <LinkAction testID="wish-photo-remove" label="Remover" onPress={() => setPhoto(null)} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <PickTile testID="wish-photo-library" label="Escolher da galeria" hint="Print do site ou foto salva" onPress={fromLibrary} />
            <PickTile testID="wish-photo-camera" label="Tirar foto" hint="Na loja ou na vitrine" onPress={fromCamera} />
          </View>
        )}
        {samplesEnabled && !photo && (
          <LinkAction testID="wish-photo-sample" label="Usar foto de exemplo" onPress={async () => setPhoto((await loadSamples())[4] ?? null)} />
        )}
      </View>

      <View style={{ gap: 4 }}>
        <TextField
          testID="wish-description"
          label="Como ela é?"
          value={description}
          onChangeText={setDescription}
          placeholder="Ex.: jaqueta jeans azul-escura, corte reto"
          maxLength={WISH_LIMITS.descriptionMaxLength}
          multiline
        />
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>Tipo de peça, cor, material e o que mais chamar atenção.</Text>
      </View>

      <View style={{ gap: 4 }}>
        <TextField
          testID="wish-link"
          label="Link da loja"
          value={link}
          onChangeText={(value) => {
            setLink(value);
            setLinkError(null);
          }}
          placeholder="Cole o endereço da página do produto"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={WISH_LIMITS.urlMaxLength}
          error={linkError}
        />
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>
          Tentamos ler a foto e o nome da peça na página. Algumas lojas não permitem; nesse caso, envie um print.
        </Text>
      </View>

      {error && <InfoBox tone="error">{error}</InfoBox>}
      <InfoBox>A análise compara a peça com o seu estilo e com as peças que você já cadastrou. Sua lista é privada.</InfoBox>
    </Screen>
  );
}

function PickTile({ label, hint, onPress, testID }: { label: string; hint: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [styles.pick, pressed && { opacity: 0.7 }]}>
      <Text style={{ fontSize: 24, color: color.text.primary }}>+</Text>
      <Text style={[typography.bodySm, { color: color.text.primary, fontFamily: typography.button.fontFamily, textAlign: "center" }]}>{label}</Text>
      <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center", fontSize: 12 }]}>{hint}</Text>
    </Pressable>
  );
}

function LinkAction({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" hitSlop={10} onPress={onPress}>
      <Text style={[typography.bodySm, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pick: {
    flex: 1,
    minHeight: 116,
    borderRadius: radius.tile,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: color.text.primary,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: 10,
  },
});
