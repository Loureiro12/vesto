import { router } from "expo-router";
import { memo, useCallback, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { AVAILABILITY_LABELS, LIMITS, thumbnailOf, type Category, type WardrobeItemRow } from "@vesto/domain";
import { useItems, useSignedUrls, usePlanUsage } from "@/lib/api";
import { useOnline } from "@/lib/query";
import { Button, Centered, Chip, Photo, Screen, Skeleton } from "@/ui/kit";
import { useNoLookYet } from "@/lib/first-steps";
import { FirstLookInvite } from "@/ui/first-steps";
import { OfflineBanner } from "@/ui/offline";
import { color, radius, space, typography } from "@/ui/theme";

// Telas 12 (Guarda-roupa) e 13 (Guarda-roupa vazio). A grade é uma FlatList
// de três colunas: só desenha as peças que estão na tela, mostra blocos de
// espera enquanto a lista carrega e um indicador em cada foto.

const COLUMNS = 3;
const GAP = 10;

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
  const online = useOnline();
  const noLookYet = useNoLookYet();
  const [filter, setFilter] = useState<Category | "ALL">("ALL");

  const all = items.data ?? [];
  const ready = all.filter((i) => i.status === "READY");
  const pending = all.filter((i) => i.status !== "READY");
  const awaitingReview = pending.filter((i) => i.status === "REVIEW_REQUIRED").length;
  const inFlight = pending.filter((i) => i.status !== "REVIEW_REQUIRED" && i.status !== "FAILED").length;
  const shown = ready.filter((i) => filter === "ALL" || i.category === filter);
  const urls = useSignedUrls(ready.map(thumbnailOf));
  const itemLimit = usePlanUsage().data?.limits.items ?? null;
  const atLimit = itemLimit !== null && all.length >= itemLimit;

  const add = () => {
    if (atLimit) {
      Alert.alert("Limite de peças", `Você chegou ao limite de ${itemLimit} peças do plano Grátis. No Premium não há limite de peças.`, [
        { text: "Agora não", style: "cancel" },
        { text: "Conhecer o Premium", onPress: () => router.push("/plans") },
      ]);
    }
    else router.push("/capture");
  };

  const { width } = useWindowDimensions();
  const tileWidth = Math.floor((width - space.screenX * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await items.refetch();
    setRefreshing(false);
  }, [items]);
  const renderItem = useCallback(
    ({ item }: { item: WardrobeItemRow }) => <ItemTile item={item} url={urls[thumbnailOf(item) ?? ""]} width={tileWidth} />,
    [urls, tileWidth],
  );
  const placeholders = useMemo(() => Array.from({ length: 9 }, (_, index) => index), []);

  if (items.isPending) {
    // Blocos com a forma dos cartões, em vez de um indicador no meio da tela.
    return (
      <Screen title="Guarda-roupa" scroll={false}>
        <Skeleton style={{ width: 150, height: 14, marginTop: -8 }} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Skeleton style={{ width: 84, height: 44, borderRadius: 22 }} />
          <Skeleton style={{ width: 130, height: 44, borderRadius: 22 }} />
          <Skeleton style={{ width: 130, height: 44, borderRadius: 22 }} />
        </View>
        <View testID="wardrobe-loading" accessibilityRole="progressbar" accessibilityLabel="Carregando suas peças" style={styles.grid}>
          {placeholders.map((index) => (
            <View key={index} style={[styles.tile, { width: tileWidth }]}>
              <Skeleton style={{ aspectRatio: 1 }} />
              <Skeleton style={{ height: 12, marginHorizontal: 8, marginBottom: 14 }} />
            </View>
          ))}
        </View>
      </Screen>
    );
  }
  // Com erro mas com dados em cache, a tela segue com a faixa "Sem conexão".
  // Sem conexão de fato, a faixa do topo da tela já avisa; esta cobre a rede que não responde.
  const offline = items.isError && items.data !== undefined && online;
  if (items.isError && !offline) {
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

  const wishlistLink = (
    <Pressable testID="wardrobe-wishlist" accessibilityRole="button" onPress={() => router.push("/wishlist")} style={styles.wishlist}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>Lista de desejos</Text>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>Peças que você pensa em comprar</Text>
      </View>
      <Text style={{ fontSize: 22, color: color.text.secondary }}>›</Text>
    </Pressable>
  );

  if (ready.length === 0) {
    return (
      <Screen
        title="Guarda-roupa"
        footer={
          !noLookYet && <>
            <Button testID="add-first-item" label="Fotografar a primeira peça" onPress={add} />
            <Button variant="text" label="Cadastrar sem foto" onPress={() => router.push("/capture")} />
          </>
        }
      >
        {pendingBanner}
        {noLookYet ? <FirstLookInvite /> : <>
        <View style={styles.emptyArt} />
        <Text style={[typography.headingSm, { color: color.text.primary }]}>Comece com oito peças</Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          Com elas os looks já variam bastante. Sugestão: três partes de cima, três de baixo e dois calçados que você mais usa.
        </Text>
        <Progress count={0} />
        </>}
        {wishlistLink}
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: space.section, marginBottom: space.section }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -24, paddingHorizontal: 24 }}>
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
        <View style={{ width: 40 }} />
      </ScrollView>
      {offline && <OfflineBanner />}
      {pendingBanner}
      {ready.length < LIMITS.activationItems && <Progress count={ready.length} />}
      {wishlistLink}
    </View>
  );

  return (
    <Screen
      title="Guarda-roupa"
      scroll={false}
      trailing={
        <Pressable testID="add-item" accessibilityRole="button" accessibilityLabel="Adicionar peça" onPress={add} style={styles.addButton}>
          <Text style={{ color: color.text.onPrimary, fontSize: 28, lineHeight: 30 }}>+</Text>
        </Pressable>
      }
      footer={<Button testID="create-look" label="Criar look" onPress={() => router.push("/create-look")} />}
    >
      <Text testID="item-count" style={[typography.bodySm, { color: color.text.secondary, marginTop: -8 }]}>
        {itemLimit === null
          ? `${ready.length} ${ready.length === 1 ? "peça" : "peças"}`
          : `${ready.length} de ${itemLimit} peças no plano Grátis`}
      </Text>
      <FlatList
        testID="wardrobe-list"
        data={shown}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        numColumns={COLUMNS}
        columnWrapperStyle={{ gap: GAP }}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Text style={[typography.bodyLg, { color: color.text.secondary, paddingVertical: 24, textAlign: "center" }]}>
            Nenhuma peça nesta categoria.
          </Text>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.brand.primary} />}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        windowSize={7}
        // A lista vai de borda a borda (para os filtros rolarem até a beira da
        // tela) e devolve as margens no conteúdo.
        style={{ flex: 1, marginHorizontal: -space.screenX, marginBottom: -24 }}
        contentContainerStyle={{ paddingHorizontal: space.screenX, paddingBottom: 24 }}
      />
    </Screen>
  );
}

const Separator = () => <View style={{ height: GAP }} />;

/** Um cartão da grade. Só é redesenhado quando a própria peça ou a foto mudam. */
const ItemTile = memo(function ItemTile({ item, url, width }: { item: WardrobeItemRow; url?: string; width: number }) {
  const unavailable = item.availability !== "AVAILABLE";
  return (
    <Pressable
      testID={`item-${item.subcategory}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}${unavailable ? `, ${AVAILABILITY_LABELS[item.availability]}` : ""}`}
      onPress={() => router.push(`/item/${item.id}`)}
      style={({ pressed }) => [styles.tile, { width }, pressed && { opacity: 0.8 }]}
    >
      <Photo
        loader={Boolean(thumbnailOf(item))}
        fit="contain"
        uri={url}
        style={[styles.tilePhoto, unavailable && { opacity: 0.45 }]}
      />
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
});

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
  wishlist: { minHeight: 64, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10 },
  banner: { minHeight: 64, borderRadius: radius.control, backgroundColor: color.feedback.warningBg, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  tile: { backgroundColor: color.background.surface, borderRadius: radius.tile, borderWidth: 1, borderColor: color.border.default, padding: 8, gap: 6 },
  tilePhoto: { aspectRatio: 1, borderRadius: 10, backgroundColor: color.background.surface },
  tileLabel: { color: color.text.primary, textAlign: "center", minHeight: 38, fontFamily: typography.tag.fontFamily, fontWeight: "500" },
  badge: { position: "absolute", top: 12, right: 12, backgroundColor: color.dark.background, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  emptyArt: { height: 190, borderRadius: radius.cardLg, borderWidth: 2, borderStyle: "dashed", borderColor: color.brand.secondary },
  track: { height: 8, borderRadius: 4, backgroundColor: color.surface.track, overflow: "hidden" },
  trackFill: { height: 8, borderRadius: 4, backgroundColor: color.brand.primary },
});
