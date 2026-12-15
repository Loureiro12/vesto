import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { OCCASION_LABELS, thumbnailOf } from "@vesto/domain";
import { useCategories, useItems, useLooks, useRestoreLook, useSignedUrls, useToggleFavorite, type LibraryLook } from "@/lib/api";
import { Tag } from "@/ui/forms";
import { Button, Centered, Chip, Photo, Screen, Segmented } from "@/ui/kit";
import { TourCard } from "@/ui/tour";
import { color, radius, typography } from "@/ui/theme";

// Tela 18 (Meus looks). Todo look gerado é salvo automaticamente. O Diário
// reúne os looks marcados como usados. "Todos" não
// inclui os descartados, e os filtros de estado e de categoria se combinam.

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

export default function Looks() {
  const looks = useLooks();
  const items = useItems();
  const favorite = useToggleFavorite();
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
  const nameOf = (id: string) => categories.data?.find((c) => c.id === id)?.name;
  const shown = all
    .filter((l) => (filter === "DISMISSED" ? l.dismissed_at !== null : l.dismissed_at === null))
    .filter((l) => (filter === "FAVORITES" ? l.favorited : filter === "WORN" ? l.worn_at !== null : true))
    .filter((l) => category === null || l.look_category_links.some((link) => link.category_id === category))
    // O Diário conta a história: do look usado mais recente para o mais antigo.
    .sort((a, b) => (filter === "WORN" ? (b.worn_at ?? "").localeCompare(a.worn_at ?? "") : 0));
  const pathOf = (itemId: string) => thumbnailOf(items.data?.find((i) => i.id === itemId));
  const urls = useSignedUrls(shown.flatMap((l) => l.look_items.map((li) => pathOf(li.item_id))));

  const open = (look: LibraryLook, view?: "tryon") =>
    router.push(`/look/${look.generation_id}?look=${look.id}${view ? "&view=tryon" : ""}`);

  return (
    <Screen
      title="Looks"
      trailing={
        <Pressable testID="looks-create" accessibilityRole="button" onPress={() => router.push("/create-look")} style={styles.create}>
          <Text style={[typography.button, { color: color.text.onPrimary, fontSize: 15 }]}>+ Criar look</Text>
        </Pressable>
      }
    >
      <TourCard tab="looks" />
      <Segmented
        testID="looks-filter"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: "Todos" },
          { value: "FAVORITES", label: "Favoritos" },
          { value: "WORN", label: "Diário" },
          { value: "DISMISSED", label: "Descartados" },
        ]}
      />
      {(categories.data?.length ?? 0) > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -24, paddingHorizontal: 24, flexGrow: 0 }}>
          <Chip label="Todas" selected={category === null} onPress={() => setCategory(null)} />
          {categories.data!.map((c) => (
            <Chip key={c.id} testID={`category-${c.name}`} label={c.name} selected={category === c.id} onPress={() => setCategory(c.id)} />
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
      ) : shown.length === 0 ? (
        <View style={{ paddingVertical: 40, gap: 6 }}>
          <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Nenhum look por aqui</Text>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>{EMPTY[filter]}</Text>
        </View>
      ) : (
        <>
          <Text testID="looks-count" style={[typography.bodySm, { color: color.text.secondary }]}>
            {shown.length} {shown.length === 1 ? "look" : "looks"}
          </Text>
          {shown.map((look) => {
            const pieces = [...look.look_items].sort((a, b) => a.position - b.position).slice(0, 3);
            const occasion = look.look_generations ? OCCASION_LABELS[look.look_generations.request.occasion] : "Look";
            return (
              <View key={look.id} style={styles.card}>
                <Pressable
                  testID="look-card"
                  accessibilityRole="button"
                  accessibilityLabel={`${look.name}, ${occasion}, ${dayLabel(look.created_at)}`}
                  onPress={() => open(look)}
                  style={styles.cardMain}
                >
                  <View style={styles.thumbs}>
                    {pieces.map((piece) => {
                      const path = pathOf(piece.item_id);
                      return <Photo key={piece.item_id} fit="contain" uri={path ? urls[path] : undefined} style={styles.thumb} />;
                    })}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text numberOfLines={1} style={[typography.titleSection, { color: color.text.primary }]}>
                      {look.name}
                    </Text>
                    <Text numberOfLines={1} style={[typography.bodySm, { color: color.text.secondary }]}>
                      {occasion} · {dayLabel(look.created_at)}
                      {look.worn_at ? " · Usado" : ""}
                    </Text>
                    {look.look_category_links.length > 0 && (
                      <View style={{ flexDirection: "row", gap: 4, marginTop: 2 }}>
                        {look.look_category_links.slice(0, 2).map((link) => {
                          const name = nameOf(link.category_id);
                          return name ? <Tag key={link.category_id} label={name} /> : null;
                        })}
                      </View>
                    )}
                  </View>
                </Pressable>
                {look.dismissed_at ? (
                  <Button variant="text" testID="look-restore" label="Restaurar" loading={restore.isPending && restore.variables === look.id} onPress={() => restore.mutate(look.id)} />
                ) : (
                  <>
                    <Pressable
                      testID="look-card-tryon"
                      accessibilityRole="button"
                      accessibilityLabel={`Ver ${look.name} em você`}
                      hitSlop={6}
                      onPress={() => open(look, "tryon")}
                      style={styles.action}
                    >
                      <View style={styles.personHead} />
                      <View style={styles.personBody} />
                    </Pressable>
                    <Pressable
                      testID="look-card-favorite"
                      accessibilityRole="button"
                      accessibilityLabel={look.favorited ? "Remover dos favoritos" : "Favoritar"}
                      accessibilityState={{ selected: look.favorited }}
                      hitSlop={6}
                      onPress={() => favorite.mutate({ id: look.id, favorited: !look.favorited })}
                      style={styles.action}
                    >
                      <Text style={{ fontSize: 22, color: look.favorited ? color.brand.primary : color.text.primary }}>
                        {look.favorited ? "♥" : "♡"}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            );
          })}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  create: { minHeight: 48, paddingHorizontal: 16, borderRadius: radius.control, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, paddingRight: 6 },
  cardMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, padding: 10 },
  thumbs: { flexDirection: "row", gap: 3, backgroundColor: color.surface.track, borderRadius: 12, padding: 5 },
  thumb: { width: 28, height: 44, borderRadius: 6, backgroundColor: color.background.surface },
  personHead: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: color.text.primary, marginBottom: 2 },
  personBody: { width: 14, height: 12, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderWidth: 1.5, borderColor: color.text.primary },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
