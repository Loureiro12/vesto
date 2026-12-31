import { router } from "expo-router";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CLIMATE_LABELS, LIMITS, occasionTitle, STYLE_LABELS, greetingName, nextStep, thumbnailOf, type NextStep } from "@vesto/domain";
import { useGenerationUsage, useItems, useLooks, useSignedUrls } from "@/lib/api";
import { useFirstSteps } from "@/lib/first-steps";
import { useSession } from "@/lib/session";
import { useReadyItems, useStyleGap } from "@/lib/wardrobe";
import { useWeather } from "@/lib/weather";
import { Button, Photo, Screen } from "@/ui/kit";
import { LimitNudge, PremiumMark, PremiumStrip, PremiumTag } from "@/ui/premium";
import { FirstLookInvite, FirstStepsCard } from "@/ui/first-steps";
import { color, radius, typography } from "@/ui/theme";
import { Private } from "@/ui/private";

// Tela 10 (Início). O posicionamento do Vestory é a evolução do estilo, então
// ela vem primeiro; o look do dia continua a um toque. O chip de clima só
// mostra a temperatura com a localização permitida; sem ela, vira um convite
// para ativar e, se o usuário negar, some.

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
  const weather = useWeather();
  const generations = useGenerationUsage().data;
  // O uso do mês aparece junto do look de hoje: o que já foi no Grátis, o que ainda resta no Premium.
  const premium = generations?.plan === "PREMIUM";
  const left = generations ? Math.max(0, generations.limit - generations.used) : 0;
  const monthUse = !generations
    ? ""
    : premium
      ? ` · ${left} ${left === 1 ? "look livre" : "looks livres"} no mês`
      : ` · ${Math.min(generations.used, generations.limit)} de ${generations.limit} looks no mês`;
  const name = greetingName(profile?.first_name);
  const forecast = weather.status === "ready" ? weather.weather : null;

  // Até o primeiro look, o convite; depois dele, a lista do que falta. Com um
  // dos dois na tela, o resto do Início fica mais curto.
  const { card } = useFirstSteps();
  const inviting = card === "invite";
  const guiding = inviting || card === "checklist";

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
    ready.length < LIMITS.activationItems && !(guiding && desired)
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

  const storyCard = (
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
      {gap.alignment !== null && !guiding && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${gap.alignment}%` }]} />
          </View>
          <Text testID="home-alignment" style={[typography.bodySm, { color: color.text.onPrimary, fontFamily: typography.button.fontFamily }]}>
            {gap.alignment}% alinhado
          </Text>
        </View>
      )}
      {!guiding && <Pressable testID="home-next-step" accessibilityRole="button" onPress={onStep} style={({ pressed }) => [styles.step, pressed && { opacity: 0.85 }]}>
        <Text style={[typography.overline, { color: color.brand.accent, fontSize: 11 }]}>Próximo passo</Text>
        <Text style={[typography.bodyMd, { color: color.text.onPrimary }]}>{stepText(step)}</Text>
      </Pressable>}
    </Pressable>
  );
  // Sem look nenhum, "Criar look" dá lugar ao convite.
  const today = !inviting && (
    <View style={styles.today}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>Look de hoje</Text>
          {premium && <PremiumTag />}
        </View>
        <Text testID="home-today" style={[typography.bodySm, { color: color.text.secondary }]}>
          {ready.length === 0
            ? "Cadastre suas primeiras peças"
            : `Com as suas ${ready.length} ${ready.length === 1 ? "peça" : "peças"}${
                forecast ? ` · ${forecast.temperatureC}° ${CLIMATE_LABELS[forecast.climate].toLowerCase()}` : ""
              }${monthUse}`}
        </Text>
      </View>
      <Button
        testID="home-cta"
        label={ready.length === 0 ? "Cadastrar" : "Criar look"}
        onPress={() => router.push(ready.length === 0 ? "/capture" : "/create-look")}
        style={styles.todayButton}
      />
    </View>
  );

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View accessible accessibilityRole="header" accessibilityLabel={name ? `${greeting()}, ${name}` : undefined} testID="home-greeting" style={{ flex: 1 }}>
          {name ? (
            <>
              <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{greeting()},</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Private style={{ flexShrink: 1 }}>
                  <Text testID="home-name" numberOfLines={1} style={[typography.headingLg, { color: color.text.primary }]}>
                    {name}
                  </Text>
                </Private>
                {premium && <PremiumMark />}
              </View>
            </>
          ) : (
            <Text style={[typography.headingMd, { color: color.text.primary }]}>{greeting()}</Text>
          )}
        </View>
        {forecast && (
          <View testID="home-weather" accessible accessibilityLabel={`Agora ${forecast.temperatureC} graus, clima ${CLIMATE_LABELS[forecast.climate].toLowerCase()}`} style={styles.chip}>
            <Text style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.button.fontFamily }]}>
              {forecast.temperatureC}° · {CLIMATE_LABELS[forecast.climate]}
            </Text>
          </View>
        )}
        {weather.status === "prompt" && (
          <Pressable testID="home-weather-enable" accessibilityRole="button" accessibilityHint="Pede a sua localização para mostrar a temperatura" onPress={() => void weather.enable()} style={styles.chip}>
            <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Ativar clima</Text>
          </Pressable>
        )}
      </View>

      {inviting && <FirstLookInvite />}
      {card === "checklist" && <FirstStepsCard />}
      {guiding ? <>{today}{storyCard}</> : <>{storyCard}{today}</>}

      {!inviting && <PremiumStrip />}

      <Pressable
        testID="home-wishlist"
        accessibilityRole="button"
        accessibilityHint="Abre a lista de peças que você pensa em comprar"
        onPress={() => router.push("/wishlist")}
        style={({ pressed }) => [styles.today, pressed && { opacity: 0.85 }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>Lista de desejos</Text>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Veja se uma peça combina com você antes de comprar</Text>
        </View>
        <Text style={{ fontSize: 22, color: color.text.secondary }}>›</Text>
      </Pressable>

      {!inviting && <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>Seu diário</Text>
        {recent.length > 0 && (
          <Pressable testID="home-diary-all" accessibilityRole="button" hitSlop={12} onPress={() => router.push({ pathname: "/looks", params: { filter: "WORN" } })}>
            <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Ver tudo</Text>
          </Pressable>
        )}
      </View>}
      {inviting ? null : recent.length === 0 ? (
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
                {look.look_generations ? ` · ${occasionTitle(look.look_generations.request)}` : ""}
              </Text>
            </Pressable>
          ))}
          {recent.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      )}
      {/* Só depois dos primeiros passos, para os dois não disputarem a tela. */}
      {card === "none" && <LimitNudge />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
  story: { backgroundColor: color.brand.primary, borderRadius: radius.cardLg, padding: 20, gap: 12 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: color.brand.primaryMid, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: color.background.primary },
  step: { backgroundColor: "rgba(32,36,32,0.28)", borderRadius: radius.control, padding: 14, gap: 4 },
  today: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, padding: 16 },
  todayButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: radius.segment },
  diaryEmpty: { borderRadius: radius.card, borderWidth: 1, borderStyle: "dashed", borderColor: color.brand.secondary, padding: 16 },
  card: { flex: 1, backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, padding: 14, gap: 6 },
  thumb: { flex: 1, height: 64, borderRadius: 8, backgroundColor: color.background.surface },
});
