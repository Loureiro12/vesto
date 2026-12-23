import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import {
  REFERENCE_LIKES,
  REFERENCE_LIKE_LABELS,
  STYLE_LABELS,
  commonTraits,
  reinforcedStyles,
  type ReferenceIntent,
  type ReferenceLike,
} from "@vesto/domain";
import { REFERENCE_LIMIT, requireAiConsent, useAddReference, useDeleteReference, useReferences, useSignedUrls, type StyleReference } from "@/lib/api";
import { loadPersonSample, samplesEnabled } from "@/lib/samples";
import { normalize, type PickedPhoto } from "@/lib/upload";
import { Sheet, Tag } from "@/ui/forms";
import { Button, Chip, InfoBox, Photo, Screen, Segmented } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Telas 33 (Referências de estilo) e 34 (Adicionar referência, painel inferior).
// O resumo "em comum" é montado no aparelho a partir das análises individuais.

function joinStyles(labels: string[]): string {
  return labels.length <= 1 ? (labels[0] ?? "") : `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
}

export default function References() {
  const references = useReferences();
  const remove = useDeleteReference();
  const [picked, setPicked] = useState<PickedPhoto | null>(null);
  const all = references.data ?? [];
  const ready = all.filter((r) => r.status === "READY");
  const urls = useSignedUrls(all.map((r) => r.image_path));
  const traits = commonTraits(ready);
  const reinforced = reinforcedStyles(ready).map((s) => STYLE_LABELS[s].toLowerCase());
  const full = all.length >= REFERENCE_LIMIT;

  // Antes da galeria: o pedido de permissão não abre por cima do painel da foto.
  const allowed = async () => {
    try {
      await requireAiConsent();
      return true;
    } catch (e) {
      Alert.alert("Referência", e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");
      return false;
    }
  };

  const pick = async () => {
    if (!(await allowed())) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset) setPicked({ uri: asset.uri, width: asset.width, height: asset.height, filename: asset.fileName });
  };

  const open = (reference: StyleReference) =>
    Alert.alert(
      reference.status === "FAILED" ? "Não conseguimos analisar" : "Referência",
      reference.status === "FAILED" ? (reference.failure_reason ?? "") : reference.traits.join(" · "),
      [
        { text: "Apagar", style: "destructive", onPress: () => remove.mutate(reference) },
        { text: "Fechar", style: "cancel" },
      ],
    );

  return (
    <Screen title="Referências de estilo" leading="back" onLeading={() => router.back()}>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Envie imagens de looks que você gosta. Elas ajudam a ajustar as próximas sugestões.
      </Text>

      {traits.length > 0 && (
        <View style={styles.summary}>
          <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>O que suas referências têm em comum</Text>
          <View testID="reference-traits" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {traits.map((trait) => (
              <Tag key={trait} tone="light" label={trait} />
            ))}
          </View>
          {reinforced.length > 0 && (
            <Text style={[typography.bodySm, { color: color.text.onPrimaryMuted }]}>Puxa para {joinStyles(reinforced)}.</Text>
          )}
        </View>
      )}

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>Suas imagens</Text>
        <Text testID="reference-count" style={[typography.bodySm, { color: color.text.secondary }]}>
          {all.length} de {REFERENCE_LIMIT}
        </Text>
      </View>
      <View style={styles.grid}>
        <Pressable
          testID="reference-add"
          accessibilityRole="button"
          accessibilityLabel="Adicionar referência"
          disabled={full}
          onPress={pick}
          style={[styles.tile, styles.add, full && { opacity: 0.4 }]}
        >
          <Text style={{ fontSize: 26, color: color.text.primary }}>+</Text>
          <Text style={[typography.bodySm, { color: color.text.primary, fontFamily: typography.tag.fontFamily }]}>Adicionar</Text>
        </Pressable>
        {samplesEnabled && !full && (
          <Pressable testID="reference-add-sample" accessibilityRole="button" onPress={async () => (await allowed()) && setPicked(await loadPersonSample())} style={[styles.tile, styles.add]}>
            <Text style={[typography.bodySm, { color: color.text.primary, fontFamily: typography.tag.fontFamily, textAlign: "center" }]}>Imagem de exemplo</Text>
          </Pressable>
        )}
        {all.map((reference) => (
          <Pressable
            key={reference.id}
            testID={`reference-${reference.status}`}
            accessibilityRole="button"
            accessibilityLabel={reference.status === "READY" ? `Referência: ${reference.traits.join(", ")}` : reference.status === "FAILED" ? "Referência com falha na análise" : "Referência em análise"}
            onPress={() => open(reference)}
            style={styles.tile}
          >
            <Photo isPrivate uri={reference.image_path ? urls[reference.image_path] : undefined} style={[StyleSheet.absoluteFill, { borderRadius: radius.tile }, reference.status !== "READY" && { opacity: 0.45 }]} />
            {reference.status === "PROCESSING" && <ActivityIndicator color={color.brand.primary} />}
            {reference.status === "FAILED" && <Tag tone="warning" label="Não analisada" />}
          </Pressable>
        ))}
      </View>
      {full && <InfoBox tone="warning">Você chegou ao limite de {REFERENCE_LIMIT} referências. Apague uma para adicionar outra.</InfoBox>}
      <InfoBox>Analisamos só as roupas da imagem, não quem aparece nela. As referências são privadas e você pode apagar quando quiser.</InfoBox>

      <AddSheet key={picked?.uri ?? "none"} photo={picked} onClose={() => setPicked(null)} onReplace={pick} />
    </Screen>
  );
}

function AddSheet({ photo, onClose, onReplace }: { photo: PickedPhoto | null; onClose: () => void; onReplace: () => void }) {
  const add = useAddReference();
  const [liked, setLiked] = useState<ReferenceLike[]>([]);
  const [intent, setIntent] = useState<ReferenceIntent>("DESIRED");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!photo) return;
    setError(null);
    try {
      const bytes = await new File(await normalize(photo)).arrayBuffer();
      // A análise segue em segundo plano; a grade mostra o andamento.
      add.mutate({ bytes, liked, intent, filename: photo.filename }, { onError: (e) => Alert.alert("Referência", e.message) });
      onClose();
    } catch {
      setError("Não conseguimos preparar a imagem. Escolha outra.");
    }
  };

  return (
    <Sheet visible={photo !== null} onClose={onClose}>
      <Text style={[typography.headingSm, { color: color.text.primary }]}>Adicionar referência</Text>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <Photo isPrivate uri={photo?.uri} style={{ width: 72, height: 96, borderRadius: 12 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>1 imagem escolhida</Text>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Print, foto salva ou foto sua</Text>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={onReplace}>
            <Text style={[typography.bodySm, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Trocar imagem</Text>
          </Pressable>
        </View>
      </View>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>
        O que você gosta nela? <Text style={{ fontFamily: typography.bodyLg.fontFamily, color: color.text.secondary }}>(opcional)</Text>
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {REFERENCE_LIKES.map((like) => (
          <Chip
            key={like}
            label={REFERENCE_LIKE_LABELS[like]}
            selected={liked.includes(like)}
            onPress={() => setLiked((list) => (list.includes(like) ? list.filter((l) => l !== like) : [...list, like]))}
          />
        ))}
      </View>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>É um estilo que você...</Text>
      <Segmented
        value={intent}
        onChange={setIntent}
        options={[
          { value: "CURRENT", label: "Já usa" },
          { value: "DESIRED", label: "Quer usar" },
        ]}
      />
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button testID="reference-submit" label="Adicionar referência" onPress={submit} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  summary: { backgroundColor: color.brand.primary, borderRadius: radius.card, padding: 16, gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "31%", flexGrow: 1, maxWidth: "32%", height: 140, borderRadius: radius.tile, backgroundColor: color.surface.placeholder, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  add: { backgroundColor: "transparent", borderWidth: 2, borderStyle: "dashed", borderColor: color.text.primary, gap: 4, padding: 8 },
});
