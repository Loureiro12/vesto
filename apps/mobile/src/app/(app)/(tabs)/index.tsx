import { router } from "expo-router";
import { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LIMITS, OCCASION_LABELS, STYLE_LABELS, nextStep, thumbnailOf, type NextStep } from "@vesto/domain";
import { useItems, useLooks, useSignedUrls } from "@/lib/api";
import { consumeLanding } from "@/lib/landing";
import { useSession } from "@/lib/session";
import { useReadyItems, useStyleGap } from "@/lib/wardrobe";
import { Button, Photo, Screen } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Tela 10 (Início). O posicionamento do Vestory é a evolução do estilo, então
// ela vem primeiro; o look do dia continua a um toque. Sem localização no
// beta, o chip de clima não aparece.

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "Usado hoje", "Usado ontem", "Usado sexta" ou "Usado em 12 de nov." */
function wornLabel(iso: string): string {
  const date = new Date(iso);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(date)) / 86_400_000);
  if (days <= 0) return "Usado hoje";
  if (days === 1) return "Usado ontem";
  if (days < 7) return `Usado ${WEEKDAYS[date.getDay()]}`;
  return `Usado em ${date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}`;
}

function stepText(step: NextStep): string {
  switch (step.kind) {
    case "ADD_ITEMS":
      return step.missing === 1
        ? "Cadastre mais 1 peça para fechar o seu diagnóstico."
        : `Cadastre mais ${step.missing} peças para fechar o seu diagnóstico.`;
    case "DEFINE_GOAL":
      return "Refaça o teste de estilo para definir aonde você quer chegar.";
    case "WEAR_ITEM":
      return `Monte um look com ${step.name} nesta semana.`;
    case "GO_IDEAL":
      return "Você já usou suas peças mais alinhadas. Experimente um look no modo Ideal.";
  }
}

export default function Home() {
  const { profile } = useSession();
  const items = useItems();
  const looks = useLooks();
  const ready = useReadyItems();
  const gap = useStyleGap();

  // Logo depois de criar a conta, o destino é o guarda-roupa vazio (tela 13).
  useEffect(() => {
    if (consumeLanding()) router.replace("/wardrobe");
  }, []);

  const diary = useMemo(
    () =>
      (looks.data ?? [])
        .filter((l) => l.worn_at && !l.dismissed_at)
        .sort((a, b) => b.worn_at!.localeCompare(a.worn_at!)),
    [looks.data],
  );
  const wornItemIds = useMemo(() => new Set(diary.flatMap((l) => l.look_items.map((li) => li.item_id))), [diary]);
  const step = nextStep(ready, profile?.style_desired ?? null, wornItemIds);

  const recent = diary.slice(0, 2);
  const pathOf = (itemId: string) => thumbnailOf(items.data?.find((i) => i.id === itemId));
  const urls = useSignedUrls(recent.flatMap((l) => l.look_items.map((li) => pathOf(li.item_id))));

  const current = profile?.primary_current ? STYLE_LABELS[profile.primary_current].toLowerCase() : null;
  const desired = gap.targetStyle ? STYLE_LABELS[gap.targetStyle].toLowerCase() : null;
  const story =
    ready.length < LIMITS.activationItems
      ? "Sua história começa pelo guarda-roupa"
      : !desired
        ? "Defina aonde você quer chegar"
        : current && current !== desired
          ? `De ${current} a ${desired}`
          : `Rumo ao seu ${desired}`;
  const month = new Date().toLocaleDateString("pt-BR", { month: "long" });

  const onStep = () => {
    if (step.kind === "ADD_ITEMS") return router.push("/capture");
    if (step.kind === "DEFINE_GOAL") return router.push("/dna");
    if (step.kind === "WEAR_ITEM") return router.push({ pathname: "/create-look", params: { requiredItemId: step.itemId } });
    router.push({ pathname: "/create-look", params: { mode: "IDEAL" } });
  };

  return (
    <Screen>
      <Text accessibilityRole="header" testID="home-greeting" style={[typography.headingMd, { color: color.text.primary }]}>
        {greeting()}
      </Text>

      <Pressable
        testID="home-story"
        accessibilityRole="button"
        accessibilityLabel={`Sua história em ${month}. ${story}. ${gap.alignment === null ? "" : `${gap.alignment}% alinhado. `}Ver evolução`}
        onPress={() => router.push("/evolution")}
        style={({ pressed }) => [styles.story, pressed && { opacity: 0.92 }]}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text style={[typography.overline, { color: color.text.onPrimaryMuted, flexShrink: 1 }]}>Sua história · {month}</Text>
          <Text style={[typography.bodySm, { color: color.text.onPrimaryMuted }]}>Ver evolução ›</Text>
        </View>
        <Text testID="home-story-title" style={[typography.headingSm, { color: color.text.onPrimary, lineHeight: 27 }]}>
          {story}
        </Text>
        {gap.alignment !== null && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${gap.alignment}%` }]} />
            </View>
            <Text testID="home-alignment" style={[typography.bodySm, { color: color.text.onPrimary, fontFamily: typography.button.fontFamily }]}>
              {gap.alignment}% alinhado
            </Text>
          </View>
        )}
        <Pressable testID="home-next-step" accessibilityRole="button" onPress={onStep} style={({ pressed }) => [styles.step, pressed && { opacity: 0.85 }]}>
          <Text style={[typography.overline, { color: color.brand.accent, fontSize: 11 }]}>Próximo passo</Text>
          <Text style={[typography.bodyMd, { color: color.text.onPrimary }]}>{stepText(step)}</Text>
        </Pressable>
      </Pressable>

      <View style={styles.today}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>Look de hoje</Text>
          <Text testID="home-today" style={[typography.bodySm, { color: color.text.secondary }]}>
            {ready.length === 0
              ? "Cadastre suas primeiras peças"
              : `Com as suas ${ready.length} ${ready.length === 1 ? "peça" : "peças"}`}
          </Text>
        </View>
        <Button
          testID="home-cta"
          label={ready.length === 0 ? "Cadastrar" : "Criar look"}
          onPress={() => router.push(ready.length === 0 ? "/capture" : "/create-look")}
          style={styles.todayButton}
        />
      </View>

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>Seu diário</Text>
        {recent.length > 0 && (
          <Pressable testID="home-diary-all" accessibilityRole="button" hitSlop={12} onPress={() => router.push({ pathname: "/looks", params: { filter: "WORN" } })}>
            <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Ver tudo</Text>
          </Pressable>
        )}
      </View>
      {recent.length === 0 ? (
        <View testID="home-diary-empty" style={styles.diaryEmpty}>
          <Text style={[typography.bodyMd, { color: color.text.secondary }]}>
            Seu diário começa no primeiro look marcado com "Vou usar este". Cada look usado vira uma página da sua história.
          </Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {recent.map((look) => (
            <Pressable
              key={look.id}
              testID="home-diary-look"
              accessibilityRole="button"
              accessibilityLabel={`${look.name}. ${wornLabel(look.worn_at!)}`}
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
              <Text numberOfLines={2} style={[typography.bodySm, { color: color.text.secondary }]}>
                {wornLabel(look.worn_at!)}
                {look.look_generations ? ` · ${OCCASION_LABELS[look.look_generations.request.occasion]}` : ""}
              </Text>
            </Pressable>
          ))}
          {recent.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  story: { backgroundColor: color.brand.primary, borderRadius: radius.cardLg, padding: 20, gap: 12 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: color.brand.primaryMid, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: color.background.primary },
  step: { backgroundColor: "rgba(32,36,32,0.28)", borderRadius: radius.control, padding: 14, gap: 4 },
  today: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, padding: 16 },
  todayButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: radius.segment },
  diaryEmpty: { borderRadius: radius.card, borderWidth: 1, borderStyle: "dashed", borderColor: color.brand.secondary, padding: 16 },
  card: { flex: 1, backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, padding: 14, gap: 6 },
  thumb: { flex: 1, height: 64, borderRadius: 8 },
});
