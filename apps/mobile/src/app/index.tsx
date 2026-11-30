import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AVAILABILITY_LABELS, CATEGORY_LABELS, LIMITS, type Category, type WardrobeItemRow } from "@vesto/domain";
import { useDeleteItem, useItems, useSetAvailability, useSignedUrls } from "@/lib/api";
import { Button, Centered, Chip, Photo, Screen } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Telas 12 (Guarda-roupa) e 13 (Guarda-roupa vazio).

const FILTERS: { value: Category | "ALL"; label: string }[] = [
  { value: "ALL", label: "Todas" },
  { value: "TOP", label: "Parte de cima" },
  { value: "BOTTOM", label: "Parte de baixo" },
  { value: "FOOTWEAR", label: "Calçados" },
  { value: "OUTERWEAR", label: "Casacos" },
  { value: "ACCESSORY", label: "Acessórios" },
  { value: "FULL_BODY", label: "Conjuntos" },
];

export default function Wardrobe() {
  const items = useItems();
  const [filter, setFilter] = useState<Category | "ALL">("ALL");
  const setAvailability = useSetAvailability();
  const deleteItem = useDeleteItem();

  const all = items.data ?? [];
  const ready = all.filter((i) => i.status === "READY");
  const pending = all.filter((i) => i.status !== "READY");
  const awaitingReview = pending.filter((i) => i.status === "REVIEW_REQUIRED").length;
  const inFlight = pending.filter((i) => i.status !== "REVIEW_REQUIRED" && i.status !== "FAILED").length;
  const shown = ready.filter((i) => filter === "ALL" || i.category === filter);
  const urls = useSignedUrls(ready.map((i) => i.original_path));
  const atLimit = all.length >= LIMITS.items;

  const openActions = (item: WardrobeItemRow) => {
    const available = item.availability === "AVAILABLE";
    Alert.alert(item.name ?? "Peça", `${CATEGORY_LABELS[item.category as Category] ?? ""} · ${AVAILABILITY_LABELS[item.availability]}`, [
      {
        text: available ? "Marcar como suja" : "Marcar como disponível",
        onPress: () => setAvailability.mutate({ id: item.id, availability: available ? "DIRTY" : "AVAILABLE" }),
      },
      {
        text: "Excluir peça",
        style: "destructive",
        onPress: () =>
          Alert.alert("Excluir esta peça?", "Ela sai do guarda-roupa e dos looks em que aparece.", [
            { text: "Cancelar", style: "cancel" },
            { text: "Excluir", style: "destructive", onPress: () => deleteItem.mutate(item) },
          ]),
      },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const add = () => {
    if (atLimit) Alert.alert("Limite de peças", `O beta permite até ${LIMITS.items} peças. Exclua uma para cadastrar outra.`);
    else router.push("/capture");
  };

  if (items.isPending) {
    return (
      <Screen title="Guarda-roupa">
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (items.isError) {
    return (
      <Screen title="Guarda-roupa" scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>
            Não foi possível carregar suas peças.
          </Text>
          <Button label="Tentar de novo" onPress={() => items.refetch()} style={{ alignSelf: "stretch" }} />
        </Centered>
      </Screen>
    );
  }

  const pendingBanner = pending.length > 0 && (
    <Pressable testID="pending-banner" accessibilityRole="button" onPress={() => router.push("/pending")} style={styles.banner}>
      <Text style={[typography.titleSection, { color: color.feedback.warningText, fontSize: 15, flex: 1 }]}>
        {awaitingReview > 0
          ? `${awaitingReview} ${awaitingReview === 1 ? "peça aguardando" : "peças aguardando"} sua revisão`
          : inFlight > 0
            ? `${inFlight} ${inFlight === 1 ? "peça em processamento" : "peças em processamento"}`
            : `${pending.length} ${pending.length === 1 ? "foto não pôde ser processada" : "fotos não puderam ser processadas"}`}
      </Text>
      <Text style={{ fontSize: 22, color: color.feedback.warningText }}>›</Text>
    </Pressable>
  );

  if (ready.length === 0) {
    return (
      <Screen
        title="Guarda-roupa"
        footer={
          <>
            <Button testID="add-first-item" label="Fotografar a primeira peça" onPress={add} />
            <Button variant="text" label="Cadastrar sem foto" onPress={() => router.push("/capture")} />
          </>
        }
      >
        {pendingBanner}
        <View style={styles.emptyArt} />
        <Text style={[typography.headingSm, { color: color.text.primary }]}>Comece com oito peças</Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          É o suficiente para o primeiro look. Sugestão: três partes de cima, três de baixo e dois calçados que você mais usa.
        </Text>
        <Progress count={0} />
      </Screen>
    );
  }

  return (
    <Screen
      title="Guarda-roupa"
      trailing={
        <Pressable testID="add-item" accessibilityRole="button" accessibilityLabel="Adicionar peça" onPress={add} style={styles.addButton}>
          <Text style={{ color: color.text.onPrimary, fontSize: 28, lineHeight: 30 }}>+</Text>
        </Pressable>
      }
      footer={<Button testID="create-look" label="Criar look" onPress={() => router.push("/create-look")} />}
    >
      <Text testID="item-count" style={[typography.bodySm, { color: color.text.secondary, marginTop: -8 }]}>
        {ready.length} de {LIMITS.items} peças no beta
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -24, paddingHorizontal: 24 }}>
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
        <View style={{ width: 40 }} />
      </ScrollView>
      {pendingBanner}
      {ready.length < LIMITS.activationItems && <Progress count={ready.length} />}
      {shown.length === 0 ? (
        <Text style={[typography.bodyLg, { color: color.text.secondary, paddingVertical: 24, textAlign: "center" }]}>
          Nenhuma peça nesta categoria.
        </Text>
      ) : (
        <View style={styles.grid}>
          {shown.map((item) => {
            const unavailable = item.availability !== "AVAILABLE";
            return (
              <Pressable
                key={item.id}
                testID={`item-${item.subcategory}`}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}${unavailable ? `, ${AVAILABILITY_LABELS[item.availability]}` : ""}`}
                onPress={() => openActions(item)}
                style={styles.tile}
              >
                <Photo uri={item.original_path ? urls[item.original_path] : undefined} style={[styles.tilePhoto, unavailable && { opacity: 0.45 }]} />
                {unavailable && (
                  <View style={styles.badge}>
                    <Text style={[typography.tag, { color: color.dark.text, fontSize: 11 }]}>{AVAILABILITY_LABELS[item.availability]}</Text>
                  </View>
                )}
                <Text numberOfLines={2} style={[typography.bodySm, styles.tileLabel]}>
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function Progress({ count }: { count: number }) {
  return (
    <View style={{ gap: 6 }} accessibilityLabel={`Progresso: ${count} de ${LIMITS.activationItems} peças`}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={[typography.bodyMd, { color: color.text.primary }]}>Progresso</Text>
        <Text style={[typography.bodyMd, { color: color.text.primary }]}>
          {count} de {LIMITS.activationItems}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${(count / LIMITS.activationItems) * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  addButton: { width: 48, height: 48, borderRadius: radius.control, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
  banner: { minHeight: 64, borderRadius: radius.control, backgroundColor: color.feedback.warningBg, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "31%", flexGrow: 1, maxWidth: "32%", backgroundColor: color.background.surface, borderRadius: radius.tile, borderWidth: 1, borderColor: color.border.default, padding: 8, gap: 6 },
  tilePhoto: { aspectRatio: 1, borderRadius: 10 },
  tileLabel: { color: color.text.primary, textAlign: "center", minHeight: 38, fontFamily: typography.tag.fontFamily, fontWeight: "500" },
  badge: { position: "absolute", top: 12, right: 12, backgroundColor: color.dark.background, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  emptyArt: { height: 190, borderRadius: radius.cardLg, borderWidth: 2, borderStyle: "dashed", borderColor: color.brand.secondary },
  track: { height: 8, borderRadius: 4, backgroundColor: color.surface.track, overflow: "hidden" },
  trackFill: { height: 8, borderRadius: 4, backgroundColor: color.brand.primary },
});
