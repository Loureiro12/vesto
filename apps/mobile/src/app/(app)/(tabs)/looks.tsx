import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { occasionTitle, thumbnailOf } from "@vesto/domain";
import { useCategories, useItems, useLooks, useRestoreLook, useSignedUrls, useToggleFavorite, type LibraryLook } from "@/lib/api";
import { useNoLookYet } from "@/lib/first-steps";
import { Tag } from "@/ui/forms";
import { Button, Centered, Chip, Photo, Screen } from "@/ui/kit";
import { FirstLookInvite, Tip } from "@/ui/first-steps";
import { color, radius, space, typography } from "@/ui/theme";

// Tela 18 (Meus looks). Todo look gerado é salvo automaticamente. O Diário
// reúne os looks marcados como usados. "Todos" não
// inclui os descartados, e os filtros de estado e de categoria se combinam.
// A lista é uma grade: cada look aparece pelas peças, não pelo nome.

type Filter = "ALL" | "FAVORITES" | "WORN" | "DISMISSED";

const EMPTY: Record<Filter, string> = {
  ALL: "Gere o primeiro look a partir das suas peças.",
  FAVORITES: "Toque no coração de um look para guardá-lo aqui.",
  WORN: 'Seu diário começa no primeiro look marcado com "Vou usar este".',
  DISMISSED: "Os looks que você descartar ficam aqui e podem ser restaurados.",
};

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(date)) / 86_400_000);
  if (days === 0) return "Hoje";
  if (days === 1) return "Ontem";
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}

const GAP = 12;

export default function Looks() {
  const looks = useLooks();
  const noLookYet = useNoLookYet();
  const items = useItems();
  const favorite = useToggleFavorite();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - space.screenX * 2 - GAP) / 2);
  const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(params.filter === "WORN" ? "WORN" : "ALL");
  // "Ver tudo" do Início abre a aba já no Diário, mesmo com ela montada.
  useEffect(() => {
    if (params.filter === "WORN") setFilter("WORN");
  }, [params.filter]);

  const all = looks.data ?? [];
  const categories = useCategories();
  const restore = useRestoreLook();
  const [category, setCategory] = useState<string | null>(null);
  const dismissed = filter === "DISMISSED";
  const dismissedCount = all.filter((l) => l.dismissed_at !== null).length;
  const shown = all
    .filter((l) => (dismissed ? l.dismissed_at !== null : l.dismissed_at === null))
    .filter((l) => (filter === "FAVORITES" ? l.favorited : filter === "WORN" ? l.worn_at !== null : true))
    // Nos descartados não há fileira de categorias, então ela não filtra.
    .filter((l) => dismissed || category === null || l.look_category_links.some((link) => link.category_id === category))
    // O Diário conta a história: do look usado mais recente para o mais antigo.
    .sort((a, b) => (filter === "WORN" ? (b.worn_at ?? "").localeCompare(a.worn_at ?? "") : 0));
  const pathOf = (itemId: string) => thumbnailOf(items.data?.find((i) => i.id === itemId));
  const urls = useSignedUrls(shown.flatMap((l) => l.look_items.map((li) => pathOf(li.item_id))));
  const uriOf = (itemId?: string) => {
    const path = itemId ? pathOf(itemId) : undefined;
    return path ? urls[path] : undefined;
  };

  const open = (look: LibraryLook) => router.push(`/look/${look.generation_id}?look=${look.id}`);

  return (
    <Screen
      title="Looks"
      trailing={
        !noLookYet && <Pressable testID="looks-create" accessibilityRole="button" onPress={() => router.push("/create-look")} style={styles.create}>
          <Text style={[typography.button, { color: color.text.onPrimary, fontSize: 15 }]}>+ Criar look</Text>
        </Pressable>
      }
    >
      {noLookYet ? (
        <FirstLookInvite />
      ) : (
        <Tip id="looks" title="Veja o look em você">
          Abra um look e toque em “Em você”: com uma foto sua de corpo inteiro, o app mostra como a combinação fica no seu corpo. A foto fica privada na sua conta.
        </Tip>
      )}
      {!dismissed && !noLookYet && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -24, paddingHorizontal: 24, flexGrow: 0 }}>
          <Chip
            testID="looks-filter-ALL"
            label="Todos"
            selected={filter === "ALL" && category === null}
            onPress={() => {
              setFilter("ALL");
              setCategory(null);
            }}
          />
          <Chip testID="looks-filter-FAVORITES" label="Favoritos" selected={filter === "FAVORITES"} onPress={() => setFilter(filter === "FAVORITES" ? "ALL" : "FAVORITES")} />
          <Chip testID="looks-filter-WORN" label="Diário" selected={filter === "WORN"} onPress={() => setFilter(filter === "WORN" ? "ALL" : "WORN")} />
          {(categories.data ?? []).map((c) => (
            <Chip key={c.id} testID={`category-${c.name}`} label={c.name} selected={category === c.id} onPress={() => setCategory(category === c.id ? null : c.id)} />
          ))}
          <View style={{ width: 40 }} />
        </ScrollView>
      )}
      {looks.isPending ? (
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      ) : looks.isError ? (
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>Não foi possível carregar seus looks.</Text>
          <Button label="Tentar de novo" onPress={() => looks.refetch()} style={{ alignSelf: "stretch" }} />
        </Centered>
      ) : (
        <>
          {(dismissed || shown.length > 0 || dismissedCount > 0) && (
            <View style={styles.countRow}>
              {dismissed ? (
                <Text style={[typography.titleSection, { color: color.text.primary }]}>Descartados</Text>
              ) : shown.length > 0 ? (
                <Text testID="looks-count" style={[typography.bodySm, { color: color.text.secondary }]}>
                  {shown.length} {shown.length === 1 ? "look" : "looks"}
                </Text>
              ) : (
                <View />
              )}
              {dismissed ? (
                <Pressable testID="looks-filter-ALL" accessibilityRole="button" hitSlop={12} onPress={() => setFilter("ALL")}>
                  <Text style={[typography.bodySm, styles.link]}>Voltar aos looks</Text>
                </Pressable>
              ) : dismissedCount > 0 ? (
                <Pressable testID="looks-filter-DISMISSED" accessibilityRole="button" hitSlop={12} onPress={() => setFilter("DISMISSED")}>
                  <Text style={[typography.bodySm, styles.link]}>Descartados ({dismissedCount})</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          {noLookYet ? null : shown.length === 0 ? (
            <View style={{ paddingVertical: 40, gap: 6 }}>
              <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Nenhum look por aqui</Text>
              <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>{EMPTY[filter]}</Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {shown.map((look) => {
                const pieces = [...look.look_items].sort((a, b) => a.position - b.position);
                const bySlot = (slot: string) => pieces.find((piece) => piece.slot === slot);
                // A peça de cima do quadro é a mais externa: a jaqueta, quando o look tem uma.
                const upper = bySlot("OUTERWEAR") ?? bySlot("TOP") ?? pieces[0];
                const lower = bySlot("BOTTOM");
                const feet = bySlot("FOOTWEAR");
                const extra = pieces.length - [upper, lower, feet].filter(Boolean).length;
                const occasion = look.look_generations ? occasionTitle(look.look_generations.request) : "Look";
                const day = filter === "WORN" && look.worn_at ? `Usado ${dayLabel(look.worn_at).toLowerCase()}` : dayLabel(look.created_at);
                return (
                  <View key={look.id} style={{ width: tile, gap: 8 }}>
                    <Pressable
                      testID="look-card"
                      accessibilityRole="button"
                      accessibilityLabel={`${look.name}, ${occasion}, ${day}${look.worn_at && filter !== "WORN" ? ", usado" : ""}`}
                      onPress={() => open(look)}
                      style={{ gap: 8 }}
                    >
                      <View style={[styles.collage, { height: Math.round(tile * 1.14) }]}>
                        <View style={styles.collageLeft}>
                          <Photo fit="contain" uri={uriOf(upper?.item_id)} style={styles.upper} />
                          <Photo fit="contain" uri={uriOf(feet?.item_id)} style={styles.feet} />
                        </View>
                        <View style={styles.collageRight}>
                          <Photo fit="contain" uri={uriOf(lower?.item_id)} style={styles.lower} />
                        </View>
                        {look.worn_at !== null && !dismissed && (
                          <View style={styles.badge}>
                            <Tag tone="dark" label="Usado" />
                          </View>
                        )}
                        {extra > 0 && (
                          <View style={styles.extra}>
                            <Tag tone="light" label={`+${extra}`} />
                          </View>
                        )}
                      </View>
                      <View style={{ gap: 2 }}>
                        <Text numberOfLines={1} style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>
                          {look.name}
                        </Text>
                        <Text numberOfLines={1} style={[typography.bodySm, { color: color.text.secondary }]}>
                          {occasion} · {day}
                        </Text>
                      </View>
                    </Pressable>
                    {dismissed ? (
                      <Button variant="secondary" testID="look-restore" label="Restaurar" loading={restore.isPending && restore.variables === look.id} onPress={() => restore.mutate(look.id)} />
                    ) : (
                      <Pressable
                        testID="look-card-favorite"
                        accessibilityRole="button"
                        accessibilityLabel={look.favorited ? `Remover ${look.name} dos favoritos` : `Favoritar ${look.name}`}
                        accessibilityState={{ selected: look.favorited }}
                        hitSlop={6}
                        onPress={() => favorite.mutate({ id: look.id, favorited: !look.favorited })}
                        style={styles.heart}
                      >
                        <Text style={{ fontSize: 19, lineHeight: 24, color: look.favorited ? color.brand.primary : color.text.primary }}>
                          {look.favorited ? "♥\uFE0E" : "♡\uFE0E"}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  create: { minHeight: 48, paddingHorizontal: 16, borderRadius: radius.control, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
  countRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { color: color.text.secondary, textDecorationLine: "underline" },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: 18 },
  collage: { flexDirection: "row", gap: 6, padding: 10, borderRadius: radius.card, backgroundColor: color.surface.track, overflow: "hidden" },
  collageLeft: { flex: 1.3, gap: 6 },
  // O topo da coluna direita fica livre para o coração.
  collageRight: { flex: 1, paddingTop: 38 },
  upper: { flex: 1, backgroundColor: "transparent" },
  feet: { height: "24%", backgroundColor: "transparent" },
  lower: { flex: 1, backgroundColor: "transparent" },
  badge: { position: "absolute", left: 8, top: 8 },
  extra: { position: "absolute", right: 8, bottom: 8 },
  heart: { position: "absolute", right: 8, top: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
