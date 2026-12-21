import { useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CATEGORY_LABELS, thumbnailOf, type Category, type WardrobeItemRow } from "@vesto/domain";
import { Chip, Photo } from "@/ui/kit";
import { color, radius, space, typography } from "@/ui/theme";

// Escolha de uma peça do guarda-roupa pela foto, com filtro por categoria.
// Usada no "Criar look" para a peça que o usuário faz questão de vestir.

const COLUMNS = 3;
const GAP = 10;
const ORDER: Category[] = ["TOP", "BOTTOM", "FOOTWEAR", "OUTERWEAR", "ACCESSORY"];

type Props = {
  visible: boolean;
  title: string;
  /** Só as peças que podem ser escolhidas. */
  items: WardrobeItemRow[];
  /** Endereço assinado de cada miniatura, pela chave de thumbnailOf. */
  urls: Record<string, string | undefined>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
};

export function ItemPicker({ visible, title, items, urls, selectedId, onSelect, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [filter, setFilter] = useState<Category | "ALL">("ALL");

  const categories = ORDER.filter((category) => items.some((i) => i.category === category));
  // O filtro some se a categoria ficar sem peças (por exemplo, ao marcar uma como indisponível).
  const active = filter !== "ALL" && categories.includes(filter) ? filter : "ALL";
  const shown = items.filter((i) => active === "ALL" || i.category === active);
  const tileWidth = Math.floor((width - space.screenX * 2 - GAP * (COLUMNS - 1)) / COLUMNS);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Fechar" />
      <View style={[styles.sheet, { height: Math.round(height * 0.82), paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[typography.headingSm, { color: color.text.primary, flex: 1 }]}>
            {title}
          </Text>
          <Pressable testID="picker-close" accessibilityRole="button" hitSlop={12} onPress={onClose}>
            <Text style={[typography.button, { color: color.brand.primary }]}>Fechar</Text>
          </Pressable>
        </View>

        {categories.length > 1 && (
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              <Chip testID="picker-filter-ALL" label="Todas" selected={active === "ALL"} onPress={() => setFilter("ALL")} />
              {categories.map((category) => (
                <Chip
                  key={category}
                  testID={`picker-filter-${category}`}
                  label={CATEGORY_LABELS[category]}
                  selected={active === category}
                  onPress={() => setFilter(category)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        <FlatList
          testID="picker-list"
          data={shown}
          keyExtractor={(item) => item.id}
          numColumns={COLUMNS}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          ListEmptyComponent={
            <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center", paddingVertical: 32 }]}>
              Nenhuma peça disponível para escolher. Cadastre peças ou marque alguma como disponível no guarda-roupa.
            </Text>
          }
          renderItem={({ item }) => {
            const selected = item.id === selectedId;
            return (
              <Pressable
                testID={`picker-item-${item.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.name ?? "Peça"}, ${CATEGORY_LABELS[item.category as Category] ?? ""}`}
                onPress={() => onSelect(item.id)}
                style={({ pressed }) => [styles.tile, { width: tileWidth }, (selected || pressed) && styles.tileOn]}
              >
                <Photo fit="contain" uri={urls[thumbnailOf(item) ?? ""]} style={styles.photo} />
                <Text numberOfLines={2} style={[typography.bodySm, styles.label]}>
                  {item.name ?? "Peça"}
                </Text>
                {selected && (
                  <View style={styles.check}>
                    <Text style={[typography.tag, { color: color.text.onPrimary, fontSize: 12 }]}>✓</Text>
                  </View>
                )}
              </Pressable>
            );
          }}
        />

        {selectedId && (
          <Pressable testID="picker-clear" accessibilityRole="button" onPress={() => onSelect(null)} style={styles.clear}>
            <Text style={[typography.button, { color: color.brand.primary }]}>Não usar uma peça específica</Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: color.overlay.scrim },
  sheet: { backgroundColor: color.background.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: color.border.default },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.screenX, paddingVertical: 14 },
  filters: { gap: 8, paddingHorizontal: space.screenX, paddingBottom: 12 },
  list: { paddingHorizontal: space.screenX, paddingBottom: 16, rowGap: GAP },
  // A borda tem sempre 2 px, para a grade não se mexer ao selecionar.
  tile: { borderRadius: radius.tile, borderWidth: 2, borderColor: color.border.default, backgroundColor: color.background.surface, padding: 6, gap: 6 },
  tileOn: { borderColor: color.brand.primary, backgroundColor: color.surface.selected },
  photo: { aspectRatio: 1, borderRadius: 10, backgroundColor: color.background.surface },
  label: { color: color.text.primary, textAlign: "center", minHeight: 36, fontFamily: typography.tag.fontFamily, fontWeight: "500" },
  check: { position: "absolute", top: 8, right: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
  clear: { minHeight: 48, alignItems: "center", justifyContent: "center", marginHorizontal: space.screenX },
});
