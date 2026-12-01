import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { OCCASION_LABELS, OUTFIT_TYPE_LABELS, thumbnailOf } from "@vesto/domain";
import { useItems, useLooks, useSignedUrls } from "@/lib/api";
import { consumeLanding } from "@/lib/landing";
import { useStyleGap } from "@/lib/wardrobe";
import { ProgressBar } from "@/ui/forms";
import { Photo, Screen } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Tela 10 (Início). Sem localização no beta, o chip de clima não aparece.

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export default function Home() {
  const items = useItems();
  const looks = useLooks();
  const gap = useStyleGap();

  // Logo depois de criar a conta, o destino é o guarda-roupa vazio (tela 13).
  useEffect(() => {
    if (consumeLanding()) router.replace("/wardrobe");
  }, []);

  const all = items.data ?? [];
  const ready = all.filter((i) => i.status === "READY").length;
  const awaiting = all.filter((i) => i.status === "REVIEW_REQUIRED").length;
  const favorites = (looks.data ?? []).filter((l) => l.favorited && !l.dismissed_at).slice(0, 2);
  const pathOf = (itemId: string) => thumbnailOf(all.find((i) => i.id === itemId));
  const urls = useSignedUrls(favorites.flatMap((l) => l.look_items.map((li) => pathOf(li.item_id))));
  const empty = ready === 0;

  return (
    <Screen>
      <Text accessibilityRole="header" testID="home-greeting" style={[typography.headingMd, { color: color.text.primary }]}>
        {greeting()}
      </Text>

      <View style={styles.hero}>
        <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>Stylist</Text>
        <Text style={[typography.headingSm, { color: color.text.onPrimary }]}>
          {empty ? "Comece pelo seu guarda-roupa" : "O que você vai vestir hoje?"}
        </Text>
        <Text style={[typography.bodyMd, { color: color.text.onPrimaryMuted }]}>
          {empty
            ? "Cadastre algumas peças e receba looks montados só com o que você já tem."
            : "Até três looks com as suas roupas, para a ocasião que você escolher."}
        </Text>
        <Pressable
          testID="home-cta"
          accessibilityRole="button"
          onPress={() => router.push(empty ? "/capture" : "/create-look")}
          style={({ pressed }) => [styles.heroButton, pressed && { opacity: 0.85 }]}
        >
          <Text style={[typography.button, { color: color.text.primary }]}>{empty ? "Cadastrar peças" : "Criar meu look"}</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable testID="home-wardrobe" accessibilityRole="button" onPress={() => router.push("/wardrobe")} style={styles.card}>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Guarda-roupa</Text>
          <Text style={[typography.headingMd, { color: color.text.primary }]}>
            {ready} {ready === 1 ? "peça" : "peças"}
          </Text>
          {awaiting > 0 && (
            <Text style={[typography.bodySm, { color: color.feedback.warningInline }]}>
              {awaiting} aguardando revisão
            </Text>
          )}
        </Pressable>
        <Pressable testID="home-alignment" accessibilityRole="button" onPress={() => router.push("/evolution")} style={styles.card}>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Alinhamento</Text>
          <Text style={[typography.headingMd, { color: color.text.primary }]}>{gap.alignment === null ? "—" : `${gap.alignment}%`}</Text>
          <ProgressBar value={(gap.alignment ?? 0) / 100} />
        </Pressable>
      </View>

      {favorites.length > 0 && (
        <>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={[typography.titleSection, { color: color.text.primary }]}>Favoritos</Text>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.push("/looks")}>
              <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Ver todos</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {favorites.map((look) => (
              <Pressable
                key={look.id}
                accessibilityRole="button"
                accessibilityLabel={look.name}
                onPress={() => router.push(`/look/${look.generation_id}?look=${look.id}`)}
                style={styles.card}
              >
                <View style={{ flexDirection: "row", gap: 4 }}>
                  {[...look.look_items]
                    .sort((a, b) => a.position - b.position)
                    .slice(0, 3)
                    .map((li) => {
                      const path = pathOf(li.item_id);
                      return <Photo key={li.item_id} fit="contain" uri={path ? urls[path] : undefined} style={styles.thumb} />;
                    })}
                </View>
                <Text numberOfLines={1} style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>
                  {look.name}
                </Text>
                <Text numberOfLines={1} style={[typography.bodySm, { color: color.text.secondary }]}>
                  {look.look_generations ? OCCASION_LABELS[look.look_generations.request.occasion] : "Look"} · {OUTFIT_TYPE_LABELS[look.type]}
                </Text>
              </Pressable>
            ))}
            {favorites.length === 1 && <View style={{ flex: 1 }} />}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.brand.primary, borderRadius: radius.cardLg, padding: 22, gap: 8 },
  heroButton: { marginTop: 8, minHeight: 52, borderRadius: radius.control, backgroundColor: color.background.primary, alignItems: "center", justifyContent: "center" },
  card: { flex: 1, backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, padding: 16, gap: 6 },
  thumb: { flex: 1, height: 64, borderRadius: 8 },
});
