import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import {
  CATEGORY_LABELS,
  CLIMATE_LABELS,
  MATERIAL_LABELS,
  PATTERN_LABELS,
  STYLES,
  STYLE_LABELS,
  FIT_LABELS,
  cutoutOf,
  formalityRangeLabel,
  isExample,
  rowToAttributes,
  type Availability,
  type Category,
} from "@vesto/domain";
import { useDeleteItem, useItems, useLooks, useSetAvailability, useSignedUrls } from "@/lib/api";
import { Tag } from "@/ui/forms";
import { Button, Card, Centered, Photo, Row, Screen, Segmented } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Tela 17 (Detalhe da peça). Peça que não está disponível nunca entra em look
// novo, mas continua aparecendo nos looks salvos.

const AVAILABILITY: { value: Availability; label: string }[] = [
  { value: "AVAILABLE", label: "Disponível" },
  { value: "DIRTY", label: "Suja" },
  { value: "LAUNDRY", label: "Lavanderia" },
  { value: "ARCHIVED", label: "Arquivada" },
];

const times = (n: number) => (n === 1 ? "1 vez" : `${n} vezes`);

export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const items = useItems();
  const looks = useLooks();
  const setAvailability = useSetAvailability();
  const deleteItem = useDeleteItem();
  const item = items.data?.find((i) => i.id === id);
  const urls = useSignedUrls([cutoutOf(item)]);
  const attributes = item ? rowToAttributes(item) : null;

  if (items.isPending) {
    return (
      <Screen leading="back" onLeading={() => router.back()}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (!item || !attributes) {
    return (
      <Screen leading="back" onLeading={() => router.back()} scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Esta peça não existe mais.</Text>
        </Centered>
      </Screen>
    );
  }

  const inLooks = (looks.data ?? []).filter((l) => !l.dismissed_at && l.look_items.some((li) => li.item_id === item.id));
  const worn = inLooks.filter((l) => l.worn_at).length;
  const favorites = inLooks.filter((l) => l.favorited).length;
  const styles_ = STYLES.filter((s) => (attributes.styleAffinities[s] ?? 0) >= 0.6)
    .sort((a, b) => attributes.styleAffinities[b]! - attributes.styleAffinities[a]!)
    .slice(0, 3);
  const available = item.availability === "AVAILABLE";

  const confirmDelete = () =>
    Alert.alert("Excluir esta peça?", "Ela sai do guarda-roupa e dos looks em que aparece. Não dá para desfazer.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => deleteItem.mutate(item, { onSuccess: () => router.back() }) },
    ]);

  return (
    <Screen
      leading="back"
      onLeading={() => router.back()}
      trailing={<Button variant="text" testID="item-edit" label="Editar" onPress={() => router.push(`/review/${item.id}`)} />}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable testID="item-delete" accessibilityRole="button" accessibilityLabel="Excluir peça" onPress={confirmDelete} style={styles.iconButton}>
            <Text style={{ fontSize: 20, color: color.feedback.error }}>✕</Text>
          </Pressable>
          <Button
            testID="item-create-look"
            label="Criar look com esta peça"
            style={{ flex: 1 }}
            disabled={!available || attributes.category === "FULL_BODY"}
            onPress={() => router.push({ pathname: "/create-look", params: { requiredItemId: item.id } })}
          />
        </View>
      }
    >
      <Photo loader={Boolean(cutoutOf(item))} fit="contain" uri={urls[cutoutOf(item) ?? ""]} label={attributes.name} style={styles.photo} />
      {isExample(item) && (
        <View testID="item-example" style={styles.example}>
          <Text style={[typography.bodyMd, { flex: 1, color: color.text.tertiary }]}>Esta foto é de exemplo.</Text>
          <Button variant="text" testID="item-use-photo" label="Usar a minha foto" onPress={() => router.push({ pathname: "/capture", params: { replace: item.id } })} style={{ paddingHorizontal: 0 }} />
        </View>
      )}
      <View style={{ gap: 2 }}>
        <Text testID="item-name" style={[typography.headingMd, { color: color.text.primary }]}>
          {attributes.name}
        </Text>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>
          {CATEGORY_LABELS[attributes.category as Category]} · Usada {times(worn)} · Em {favorites} {favorites === 1 ? "favorito" : "favoritos"}
        </Text>
      </View>

      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15, marginBottom: -4 }]}>Disponibilidade</Text>
      <Segmented
        testID="availability"
        value={item.availability === "UNAVAILABLE" ? "ARCHIVED" : item.availability}
        onChange={(availability) => setAvailability.mutate({ id: item.id, availability })}
        options={AVAILABILITY}
      />

      <Card>
        <Row label="Cor" value={attributes.colorPrimary.name} swatch={attributes.colorPrimary.hex} />
        <Row label="Estampa" value={PATTERN_LABELS[attributes.pattern]} />
        <Row label="Formalidade" value={formalityRangeLabel(attributes.formalityMin, attributes.formalityMax)} />
        <Row label="Clima" value={attributes.climates.map((c, i) => (i === 0 ? CLIMATE_LABELS[c] : CLIMATE_LABELS[c].toLowerCase())).join(", ")} />
        <Row label="Material" value={MATERIAL_LABELS[attributes.material]} />
        <Row last label="Modelagem" value={FIT_LABELS[attributes.fit]} />
      </Card>

      {styles_.length > 0 && (
        <>
          <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15, marginBottom: -4 }]}>Combina com os estilos</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {styles_.map((style, index) => (
              <Tag key={style} tone={index === 0 ? "dark" : "neutral"} label={STYLE_LABELS[style]} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { height: 240, borderRadius: radius.cardLg, backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default },
  example: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: color.surface.selected },
  iconButton: { width: 56, height: 56, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
