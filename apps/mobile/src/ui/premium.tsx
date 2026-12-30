import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { PLAN_LIMITS, type SubscriptionRow } from "@vesto/domain";
import { useGenerationUsage, usePlanUsage } from "@/lib/api";
import { useFirstOfferTurn } from "@/lib/first-offer";
import { annualSaving, useStore } from "@/lib/purchases";
import { useSession } from "@/lib/session";
import { ProgressBar, Sheet } from "./forms";
import { Button } from "./kit";
import { color, radius, typography } from "./theme";

// Convites para o Premium fora da tela de planos: a faixa do Início, o aviso
// de limite próximo e os cartões do Perfil. O Premium tem identidade própria
// (fundo escuro, diamante e detalhes em bege) para não se confundir com os
// cartões verdes da evolução. Todos levam à tela de planos; a compra é lá.

const P = PLAN_LIMITS.PREMIUM;
const F = PLAN_LIMITS.FREE;
const openPlans = () => router.push("/plans");

export function DiamondIcon({ size = 20, stroke = color.brand.accent }: { size?: number; stroke?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 3h12l4 6-10 12L2 9z" stroke={stroke} fill="none" />
      <Path d="M2 9h20M12 21 8 9l4-6 4 6z" stroke={stroke} fill="none" />
    </Svg>
  );
}

/** Preço e teste grátis da loja para os convites. Sem loja, tudo vem nulo e os textos ficam sem preço. */
export function useOffer() {
  const store = useStore();
  const annual = store.data?.annual ?? null;
  const monthly = store.data?.monthly ?? null;
  return {
    /** "7 dias grátis", quando a loja oferece o teste a esta pessoa. */
    trial: store.data ? (annual ? store.data.trial.annual : store.data.trial.monthly) : null,
    annualPrice: annual?.product.priceString ?? null,
    perMonth: annual?.product.pricePerMonthString ?? monthly?.product.priceString ?? null,
    saving: annualSaving(annual, monthly),
  };
}

const cta = (trial: string | null) => (trial ? `Testar ${trial}` : "Conhecer o Premium");

/** Faixa do Início no plano Grátis. Muda de tom quando resta um look e quando o mês acabou. */
export function PremiumStrip() {
  const usage = useGenerationUsage().data;
  const { trial } = useOffer();
  if (!usage || usage.plan !== "FREE") return null;
  const left = usage.limit - usage.used;

  if (left <= 0) {
    return (
      <Pressable testID="premium-strip" accessibilityRole="button" onPress={openPlans} style={({ pressed }) => [styles.strip, pressed && styles.pressed]}>
        <View style={styles.main}>
          <Text style={styles.title}>{`Seus ${usage.limit} looks do mês acabaram`}</Text>
          <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>Continue agora com o Premium</Text>
        </View>
        <View style={[styles.pill, { backgroundColor: color.brand.accent }]}>
          <Text style={[styles.pillLabel, { color: color.text.primary }]}>{trial ? "Testar grátis" : "Ver Premium"}</Text>
        </View>
      </Pressable>
    );
  }

  if (left === 1) {
    return (
      <Pressable testID="premium-strip" accessibilityRole="button" onPress={openPlans} style={({ pressed }) => [styles.strip, styles.warn, pressed && styles.pressed]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={styles.main}>
            <Text style={[styles.title, { color: color.feedback.warningText }]}>Resta 1 look neste mês</Text>
            <Text style={[typography.bodySm, { color: color.feedback.warningText }]}>{`No Premium são ${P.generationsPerMonth} por mês`}</Text>
          </View>
          <View style={[styles.pill, { backgroundColor: color.dark.background }]}>
            <DiamondIcon size={16} />
            <Text style={[styles.pillLabel, { color: color.text.onPrimary }]}>Ver Premium</Text>
          </View>
        </View>
        <View style={styles.warnTrack}>
          <View style={[styles.warnFill, { width: `${(usage.used / usage.limit) * 100}%` }]} />
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable testID="premium-strip" accessibilityRole="button" onPress={openPlans} style={({ pressed }) => [styles.strip, pressed && styles.pressed]}>
      <View style={styles.badge}>
        <DiamondIcon />
      </View>
      <View style={styles.main}>
        {trial && <Text style={[typography.overline, styles.over]}>{trial}</Text>}
        <Text style={styles.title}>Seja Premium</Text>
        <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>{`${P.generationsPerMonth} looks por mês e peças sem limite`}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const nudgeKey = (userId: string) => `vesto.premium-nudge.${userId}`;
const thisMonth = () => new Date().toISOString().slice(0, 7);

/**
 * Aviso de limite próximo: abre sobre o Início quando resta um look no mês do
 * plano Grátis. Aparece uma vez por mês; depois de fechado, não volta.
 */
export function LimitNudge() {
  const { userId } = useSession();
  const usage = useGenerationUsage().data;
  const { trial, annualPrice, perMonth, saving } = useOffer();
  const [visible, setVisible] = useState(false);
  // No primeiro acesso quem fala do Premium é a oferta de boas-vindas.
  const offerTurn = useFirstOfferTurn();
  const due = Boolean(!offerTurn && userId && usage && usage.plan === "FREE" && usage.limit - usage.used === 1);

  useEffect(() => {
    if (!due || !userId) return;
    let cancelled = false;
    AsyncStorage.getItem(nudgeKey(userId))
      .then((seen) => {
        if (cancelled || seen === thisMonth()) return;
        setVisible(true);
        void AsyncStorage.setItem(nudgeKey(userId), thisMonth()).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [due, userId]);

  if (!usage) return null;
  const close = () => setVisible(false);
  return (
    <Sheet visible={visible} onClose={close}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <PremiumTag label="Vestory Premium" />
        <Pressable testID="nudge-close" accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12} onPress={close} style={styles.close}>
          <Text style={{ fontSize: 24, color: color.text.secondary }}>×</Text>
        </Pressable>
      </View>
      <View style={{ gap: 8 }}>
        <Text testID="nudge-title" accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>
          Resta 1 look neste mês
        </Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          {`Com o Premium são ${P.generationsPerMonth} looks por mês, peças sem limite e ${P.previewsPerMonth} prévias no provador.`}
        </Text>
      </View>
      <View style={{ gap: 6 }} accessibilityLabel={`Looks neste mês: ${usage.used} de ${usage.limit}`}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={[typography.bodyMd, { color: color.text.primary }]}>Looks neste mês</Text>
          <Text style={[typography.bodyMd, styles.strong]}>{`${usage.used} de ${usage.limit}`}</Text>
        </View>
        <ProgressBar value={usage.used / usage.limit} />
      </View>
      {annualPrice && (
        <View style={styles.price}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>Plano anual</Text>
            <Text style={[typography.headingMd, { color: color.text.primary }]}>
              {annualPrice}
              <Text style={[typography.bodyMd, { color: color.text.secondary }]}> por ano</Text>
            </Text>
            {perMonth && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{`Equivale a ${perMonth} por mês`}</Text>}
          </View>
          {saving !== null && (
            <View style={styles.saving}>
              <Text style={[typography.tag, { color: color.text.onSelected }]}>{`Economize ${saving}%`}</Text>
            </View>
          )}
        </View>
      )}
      <View style={{ gap: 4 }}>
        <Button
          testID="nudge-open"
          label={cta(trial)}
          onPress={() => {
            close();
            openPlans();
          }}
        />
        <Button testID="nudge-dismiss" variant="text" label="Agora não" onPress={close} />
      </View>
    </Sheet>
  );
}

/** Selo escuro com o diamante: ao lado do nome do assinante e no topo do aviso. */
export function PremiumTag({ label = "Premium" }: { label?: string }) {
  return (
    <View style={styles.tag}>
      <DiamondIcon size={13} />
      <Text style={[typography.tag, { color: color.text.onPrimary }]}>{label}</Text>
    </View>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

/** Situação da assinatura em uma linha curta, para o cartão do assinante. */
function memberLine(subscription: SubscriptionRow | null): string {
  if (!subscription?.period_ends_at || (subscription.plan !== "PREMIUM" && subscription.courtesy_until)) {
    return subscription?.courtesy_until ? `Cortesia até ${day(subscription.courtesy_until)}` : "Assinatura ativa";
  }
  const end = day(subscription.period_ends_at);
  if (subscription.status === "GRACE") return `Pagamento pendente. Atualize na loja até ${end}`;
  if (subscription.status === "TRIAL" && subscription.will_renew) return `Teste grátis até ${end}`;
  return subscription.will_renew ? `Renova em ${end}` : `Premium até ${end}`;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={[typography.headingSm, { color: color.text.onPrimary }]}>{value}</Text>
      <Text style={[typography.tag, { color: color.dark.textMuted, fontFamily: typography.bodySm.fontFamily }]}>{label}</Text>
    </View>
  );
}

/** Avatar do Perfil: no Premium fica escuro, com aro bege e o diamante no canto. */
export function Avatar({ letter, premium }: { letter: string; premium: boolean }) {
  return (
    <View style={{ width: 60, height: 60 }}>
      <View style={[styles.avatar, premium && styles.avatarPremium]}>
        <Text style={[typography.headingMd, { color: premium ? color.brand.accent : color.text.primary }]}>{letter}</Text>
      </View>
      {premium && (
        <View style={styles.avatarBadge}>
          <DiamondIcon size={12} />
        </View>
      )}
    </View>
  );
}

/** Diamante em um círculo escuro: marca discreta do assinante ao lado do nome. */
export function PremiumMark({ size = 26 }: { size?: number }) {
  return (
    <View accessible accessibilityLabel="Assinante Premium" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.dark.background, alignItems: "center", justifyContent: "center" }}>
      <DiamondIcon size={size / 2} />
    </View>
  );
}

/** Cartão do Perfil: a oferta no plano Grátis, o estado da assinatura no Premium. */
export function PremiumCard() {
  const usage = usePlanUsage().data;
  const { trial, perMonth } = useOffer();
  if (!usage) return null;

  if (usage?.plan === "PREMIUM") {
    const looks = Math.max(0, usage.limits.generationsPerMonth - usage.used.GENERATION);
    const previews = Math.max(0, usage.tryon.included.limit - usage.tryon.included.used);
    return (
      <View testID="premium-member" style={[styles.card, { gap: 16 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <DiamondIcon size={16} />
            <Text style={[typography.overline, styles.over]}>Vestory Premium</Text>
          </View>
          <Pressable testID="profile-plan" accessibilityRole="button" accessibilityLabel="Gerenciar assinatura" hitSlop={12} onPress={openPlans}>
            <Text style={[typography.bodyMd, styles.strong, { color: color.brand.accent }]}>Gerenciar ›</Text>
          </Pressable>
        </View>
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={[typography.headingSm, { color: color.text.onPrimary, lineHeight: 27 }]}>
            Você é Premium
          </Text>
          <Text testID="premium-member-status" style={[typography.bodySm, { color: color.dark.textMuted }]}>
            {memberLine(usage.subscription)}
          </Text>
        </View>
        <View style={styles.rule} />
        <Text style={[typography.overline, { color: color.dark.textMuted }]}>Disponível neste mês</Text>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Stat value={String(looks)} label={`looks de ${usage.limits.generationsPerMonth}`} />
          <Stat value={String(previews)} label={`prévias de ${usage.tryon.included.limit}`} />
          <Stat value="Livre" label="peças sem limite" />
        </View>
        {usage.tryon.credits > 0 && (
          <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>Créditos do provador: {usage.tryon.credits}</Text>
        )}
      </View>
    );
  }

  const benefits = [
    `${P.generationsPerMonth} looks por mês, em vez de ${F.generationsPerMonth}`,
    "Guarda-roupa sem limite de peças",
    `${P.previewsPerMonth} prévias no provador todo mês`,
  ];
  return (
    <View testID="premium-card" style={styles.card}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <DiamondIcon size={16} />
        <Text style={[typography.overline, styles.over]}>Vestory Premium</Text>
      </View>
      <Text accessibilityRole="header" style={[typography.headingSm, { color: color.text.onPrimary, lineHeight: 27 }]}>
        Mais looks, sem limite de peças
      </Text>
      <View style={{ gap: 6 }}>
        {benefits.map((benefit) => (
          <View key={benefit} style={{ flexDirection: "row", gap: 10 }}>
            <Text style={{ color: color.brand.accent, fontSize: 14, lineHeight: 21 }}>✓</Text>
            <Text style={[typography.bodyMd, { flex: 1, color: color.dark.text }]}>{benefit}</Text>
          </View>
        ))}
      </View>
      <Pressable testID="profile-plan" accessibilityRole="button" onPress={openPlans} style={({ pressed }) => [styles.cardButton, pressed && styles.pressed]}>
        <Text style={[typography.button, { color: color.text.primary }]}>{cta(trial)}</Text>
      </Pressable>
      <Text style={[typography.bodySm, { color: color.dark.textMuted, textAlign: "center" }]}>
        {perMonth ? `${trial ? "Depois, a" : "A"} partir de ${perMonth} por mês no plano anual. ` : ""}Cancele quando quiser.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: color.dark.background, borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: 16 },
  warn: { flexDirection: "column", alignItems: "stretch", gap: 10, backgroundColor: color.feedback.warningBg },
  pressed: { opacity: 0.88 },
  badge: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(214,200,178,0.16)", alignItems: "center", justifyContent: "center" },
  main: { flex: 1, gap: 2 },
  over: { color: color.brand.accent, fontSize: 11 },
  title: { fontFamily: typography.headingSm.fontFamily, fontSize: 17, letterSpacing: -0.3, color: color.text.onPrimary },
  chevron: { fontSize: 22, color: color.brand.accent },
  pill: { minHeight: 44, paddingHorizontal: 14, borderRadius: radius.segment, flexDirection: "row", alignItems: "center", gap: 8 },
  pillLabel: { fontFamily: typography.button.fontFamily, fontSize: 14 },
  warnTrack: { height: 8, borderRadius: 4, backgroundColor: "#E4D5B3", overflow: "hidden" },
  warnFill: { height: 8, borderRadius: 4, backgroundColor: color.feedback.warningInline },
  strong: { fontFamily: typography.titleSection.fontFamily, color: color.text.primary },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -12 },
  price: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: color.background.surface, borderRadius: radius.control, padding: 16 },
  saving: { backgroundColor: color.surface.selected, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: color.dark.background, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  rule: { height: 1, backgroundColor: "rgba(214,200,178,0.24)" },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: color.brand.accent, alignItems: "center", justifyContent: "center" },
  avatarPremium: { backgroundColor: color.dark.background, borderWidth: 2, borderColor: color.brand.accent },
  avatarBadge: { position: "absolute", right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: color.dark.background, borderWidth: 2, borderColor: color.background.primary, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: color.dark.background, borderRadius: radius.cardLg, padding: 20, gap: 14 },
  cardButton: { minHeight: 52, borderRadius: radius.control, backgroundColor: color.brand.accent, alignItems: "center", justifyContent: "center" },
});
