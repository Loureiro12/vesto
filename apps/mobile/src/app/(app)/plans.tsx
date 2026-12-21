import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { PLAN_LIMITS } from "@vesto/domain";
import { usePlanUsage, usePurchase } from "@/lib/api";
import { buyPackage, buyProduct, loadStore, managementUrl, purchasesAvailable, restorePurchases } from "@/lib/purchases";
import { Tag } from "@/ui/forms";
import { Button, Card, InfoBox, Row, Screen, Skeleton } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Planos: o que o Premium inclui (com o Grátis ao lado), a escolha entre anual
// e mensal com o botão de assinar fixo no rodapé, o uso do mês e os créditos do
// provador. A compra é feita pela loja; o plano só muda depois que o servidor
// confere a compra.

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;

/** O que o Premium inclui, em linguagem de uso, com o que o Grátis oferece ao lado. */
const P = PLAN_LIMITS.PREMIUM;
const F = PLAN_LIMITS.FREE;
const BENEFITS: { title: string; detail?: string; free: string }[] = [
  { title: "Guarda-roupa sem limite de peças", free: `até ${F.items} peças` },
  { title: `${P.generationsPerMonth} gerações de looks por mês`, detail: "Cada geração traz até três looks com as suas peças.", free: `${F.generationsPerMonth} por mês` },
  { title: `${P.previewsPerMonth} prévias no provador por mês`, detail: "Veja o look no seu corpo antes de se vestir.", free: `${F.previewsTrial} para experimentar, uma vez só` },
  {
    title: `${P.wishAnalysesPerMonth} análises de compra e ${P.storeSearchesPerMonth} buscas em lojas por mês`,
    detail: "Saiba se a peça combina com o que você já tem e onde encontrar.",
    free: `${F.wishAnalysesPerMonth} análises e ${F.storeSearchesPerMonth} buscas`,
  },
  { title: `${P.wardrobeAnalysesPerMonth} análises do guarda-roupa por mês`, detail: "O que falta e o que comprar em seguida.", free: `${F.wardrobeAnalysesPerMonth} por mês` },
];

/** Quanto o anual economiza em relação a doze meses do mensal, em % inteiro. */
function annualSaving(annual: PurchasesPackage | null, monthly: PurchasesPackage | null): number | null {
  if (!annual || !monthly || monthly.product.price <= 0) return null;
  const saving = Math.round((1 - annual.product.price / (monthly.product.price * 12)) * 100);
  return saving >= 5 ? saving : null;
}

function money(value: number, currency: string): string | null {
  try {
    return value.toLocaleString("pt-BR", { style: "currency", currency });
  } catch {
    return null;
  }
}

/** Teste grátis da loja para o pacote, em dias ("7 dias grátis"), se houver. */
function freeTrial(option: PurchasesPackage): string | null {
  const intro = option.product.introPrice;
  if (!intro || intro.price !== 0) return null;
  const perUnit: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
  const days = (perUnit[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits * Math.max(1, intro.cycles);
  return days > 0 ? `${days} dias grátis` : null;
}

const date = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

export default function Plans() {
  const usage = usePlanUsage();
  const available = purchasesAvailable();
  const store = useQuery({ queryKey: ["store"], queryFn: loadStore, enabled: available, staleTime: 5 * 60 * 1000 });
  const purchase = usePurchase();
  const [choice, setChoice] = useState<"annual" | "monthly">("annual");

  const plan = usage.data?.plan ?? "FREE";
  const subscription = usage.data?.subscription ?? null;
  const premium = plan === "PREMIUM";
  const packages = store.data ? { annual: store.data.annual, monthly: store.data.monthly } : null;
  const selected: PurchasesPackage | null = packages ? (packages[choice] ?? packages.annual ?? packages.monthly) : null;

  const run = (action: () => Promise<boolean | void>, done: string) =>
    purchase.mutate(action, {
      onSuccess: (bought) => {
        if (bought) Alert.alert("Tudo certo", done);
      },
    });

  const manage = async () => {
    const url = await managementUrl();
    if (url) void Linking.openURL(url);
    else Alert.alert("Gerenciar assinatura", "Abra a sua conta na loja de aplicativos, em Assinaturas, para alterar ou cancelar.");
  };

  const status = (): string => {
    if (!premium) return "Você está no plano Grátis.";
    if (!subscription?.period_ends_at || (subscription.plan !== "PREMIUM" && subscription.courtesy_until)) {
      return subscription?.courtesy_until ? `Premium de cortesia até ${date(subscription.courtesy_until)}.` : "Você é Premium.";
    }
    const end = date(subscription.period_ends_at);
    if (subscription.status === "GRACE") return `Não conseguimos cobrar a renovação. Atualize o pagamento na loja até ${end} para manter o Premium.`;
    if (subscription.status === "TRIAL" && subscription.will_renew) return `Teste grátis até ${end}. Depois, a assinatura é cobrada automaticamente.`;
    return subscription.will_renew ? `Premium ativo. Renova em ${end}.` : `Assinatura cancelada. O Premium vale até ${end}.`;
  };

  const trial = selected ? freeTrial(selected) : null;
  const saving = packages ? annualSaving(packages.annual, packages.monthly) : null;
  const selectedPrice = selected ? `${selected.product.priceString} por ${selected === packages?.annual ? "ano" : "mês"}` : "";
  const offering = !premium && packages !== null && selected !== null;
  const data = usage.data;
  const meters: { label: string; used: number; limit: number }[] = data
    ? [
        ...(data.limits.items === null ? [] : [{ label: "Peças no guarda-roupa", used: data.items, limit: data.limits.items }]),
        { label: "Gerações de looks", used: data.used.GENERATION, limit: data.limits.generationsPerMonth },
        { label: "Análises de compra", used: data.used.WISH_ANALYSIS, limit: data.limits.wishAnalysesPerMonth },
        { label: premium ? "Prévias no provador" : "Prévias para experimentar", used: data.tryon.included.used, limit: data.tryon.included.limit },
      ]
    : [];
  const cheapest = store.data ? Math.min(...store.data.credits.map((pack) => pack.product.price / pack.credits)) : 0;

  return (
    <Screen
      title="Planos"
      leading="back"
      onLeading={() => router.back()}
      footer={
        offering ? (
          <>
            <Button
              testID="plans-subscribe"
              label={trial ? `Começar ${trial}` : "Assinar o Premium"}
              loading={purchase.isPending}
              onPress={() => run(() => buyPackage(selected), "Seu Premium já está ativo.")}
            />
            <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
              {trial ? `Depois, ${selectedPrice}. ` : `${selectedPrice}. `}Cancele quando quiser.
            </Text>
          </>
        ) : undefined
      }
    >
      <View style={styles.hero}>
        <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>{premium ? "Seu plano" : "Vestory Premium"}</Text>
        <Text accessibilityRole="header" style={[typography.headingMd, { color: color.text.onPrimary }]}>
          {premium ? "Você é Premium" : "Mais looks, sem limite de peças"}
        </Text>
        <Text style={[typography.bodyMd, { color: color.text.onPrimaryMuted }]}>
          {premium ? (usage.isLoading ? "…" : status()) : "Use o Vestory todos os dias, com folga: mais gerações, provador todo mês e o guarda-roupa inteiro."}
        </Text>
        {!premium && trial && (
          <View style={styles.heroPill}>
            <Text style={[typography.tag, { color: color.brand.primary }]}>{trial} para novos assinantes</Text>
          </View>
        )}
        <Text testID="plans-current" style={[typography.bodySm, { color: color.text.onPrimaryMuted, marginTop: 4 }]}>
          Plano atual: {premium ? "Premium" : "Grátis"}
        </Text>
      </View>

      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>
          {premium ? "O seu Premium inclui" : "O que você ganha no Premium"}
        </Text>
        <Card style={{ paddingVertical: 6 }}>
          {BENEFITS.map((benefit, index) => (
            <View key={benefit.title} style={[styles.benefit, index > 0 && styles.divider]}>
              <View style={styles.check}>
                <Text style={{ color: color.text.onPrimary, fontSize: 13, lineHeight: 15 }}>✓</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[typography.bodyLg, styles.strong]}>{benefit.title}</Text>
                {benefit.detail && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{benefit.detail}</Text>}
                {!premium && <Text style={[typography.bodySm, { color: color.text.tertiary }]}>No Grátis: {benefit.free}</Text>}
              </View>
            </View>
          ))}
        </Card>
      </View>

      {!available && (
        <InfoBox>As compras não estão disponíveis nesta versão do app. Atualize o Vestory pela loja para assinar.</InfoBox>
      )}
      {available && store.isLoading && <Skeleton style={{ height: 120, borderRadius: radius.card }} />}
      {available && store.isError && (
        <InfoBox tone="error">Não conseguimos carregar os preços. Verifique a conexão e abra esta tela de novo.</InfoBox>
      )}

      {offering && (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>Escolha como pagar</Text>
          {(["annual", "monthly"] as const).map((key) => {
            const option = packages[key];
            if (!option) return null;
            const active = option === selected;
            const perMonth = key === "annual" ? option.product.pricePerMonthString : null;
            const optionTrial = freeTrial(option);
            return (
              <Pressable
                key={key}
                testID={`plans-${key}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setChoice(key)}
                style={[styles.option, active && styles.optionActive]}
              >
                <View style={[styles.radio, active && styles.radioActive]} />
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <Text style={[typography.titleSection, { color: color.text.primary }]}>{key === "annual" ? "Anual" : "Mensal"}</Text>
                    {key === "annual" && saving !== null && <Tag label={`Economize ${saving}%`} tone="dark" />}
                  </View>
                  <Text style={[typography.bodyLg, styles.strong]}>
                    {option.product.priceString} por {key === "annual" ? "ano" : "mês"}
                  </Text>
                  <Text style={[typography.bodySm, { color: color.text.secondary }]}>
                    {key === "annual" ? (perMonth ? `Equivale a ${perMonth} por mês, em uma cobrança só` : "Uma cobrança por ano") : "Cobrado todo mês"}
                  </Text>
                  {optionTrial && (
                    <Text testID={`plans-${key}-trial`} style={[typography.bodySm, { color: color.feedback.success, fontFamily: typography.titleSection.fontFamily }]}>
                      {optionTrial} para novos assinantes
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>
            {trial ? `Você não paga nada durante o teste. Depois dele, ${selectedPrice} são cobrados automaticamente, se você não cancelar antes. ` : ""}
            A assinatura renova automaticamente pelo mesmo valor até você cancelar. Cancele quando quiser na sua conta da loja, até 24 horas antes
            da renovação.
          </Text>
        </View>
      )}

      {meters.length > 0 && (
        <View style={{ gap: 12 }}>
          <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>
            Seu uso no plano {premium ? "Premium" : "Grátis"}
          </Text>
          <Card style={{ paddingVertical: 14, gap: 14 }}>
            {meters.map((meter) => {
              const full = meter.used >= meter.limit;
              return (
                <View key={meter.label} accessible accessibilityLabel={`${meter.label}: ${meter.used} de ${meter.limit}`} style={{ gap: 6 }}>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Text style={[typography.bodyMd, { color: color.text.primary, flex: 1 }]}>{meter.label}</Text>
                    <Text style={[typography.bodyMd, styles.strong, full && { color: color.feedback.warningInline }]}>
                      {meter.used} de {meter.limit}
                    </Text>
                  </View>
                  <View style={styles.track}>
                    <View
                      style={[
                        styles.trackFill,
                        { width: `${meter.limit > 0 ? Math.min(100, Math.round((meter.used / meter.limit) * 100)) : 100}%` },
                        full && { backgroundColor: color.feedback.warningInline },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>
              Os limites mensais voltam a zero no dia 1º de cada mês.
            </Text>
          </Card>
        </View>
      )}

      {store.data && store.data.credits.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>Créditos do provador</Text>
          <Text style={[typography.bodyMd, { color: color.text.secondary }]}>
            Para ver mais looks no seu corpo além do que o plano inclui. Cada crédito vale uma prévia, a compra é avulsa (não é assinatura) e os
            créditos não vencem.
            {data ? ` Você tem ${data.tryon.credits} ${data.tryon.credits === 1 ? "crédito" : "créditos"}.` : ""}
          </Text>
          {store.data.credits.map((pack) => {
            const unit = pack.product.price / pack.credits;
            const each = money(unit, pack.product.currencyCode);
            const best = store.data.credits.length > 1 && unit === cheapest;
            return (
              <Pressable
                key={pack.product.identifier}
                testID={`plans-credits-${pack.credits}`}
                accessibilityRole="button"
                accessibilityLabel={`Comprar ${pack.credits} prévias por ${pack.product.priceString}`}
                disabled={purchase.isPending}
                onPress={() => run(() => buyProduct(pack.product), `${pack.credits} créditos adicionados.`)}
                style={({ pressed }) => [styles.option, pressed && styles.optionActive]}
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <Text style={[typography.titleSection, { color: color.text.primary }]}>{pack.credits} prévias</Text>
                    {best && <Tag label="Melhor preço" />}
                  </View>
                  {each && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{each} por prévia</Text>}
                </View>
                <View style={styles.price}>
                  <Text style={[typography.button, { fontSize: 14, color: color.text.onPrimary }]}>{pack.product.priceString}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {purchase.error && <InfoBox tone="error">{purchase.error.message}</InfoBox>}

      <Card>
        {premium && subscription?.plan === "PREMIUM" && <Row testID="plans-manage" label="Gerenciar ou cancelar assinatura" value="" onPress={() => void manage()} />}
        {available && (
          <Row
            testID="plans-restore"
            label="Restaurar compras"
            value=""
            onPress={() => {
              if (!purchase.isPending) run(restorePurchases, "Compras conferidas.");
            }}
          />
        )}
        {TERMS_URL && <Row label="Termos de uso" value="" onPress={() => void Linking.openURL(TERMS_URL)} />}
        {PRIVACY_URL && <Row last label="Política de privacidade" value="" onPress={() => void Linking.openURL(PRIVACY_URL)} />}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.brand.primary, borderRadius: radius.cardLg, padding: 20, gap: 6 },
  heroPill: { alignSelf: "flex-start", backgroundColor: color.brand.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, marginTop: 6 },
  benefit: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  check: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center", marginTop: 1 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border.default },
  strong: { color: color.text.primary, fontFamily: typography.titleSection.fontFamily },
  // A borda tem sempre 2 px, para o cartão não se mexer ao selecionar.
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: color.border.default,
    backgroundColor: color.background.surface,
  },
  optionActive: { borderColor: color.brand.primary, backgroundColor: color.surface.selected },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color.border.input, backgroundColor: color.background.surface },
  radioActive: { borderColor: color.brand.primary, borderWidth: 7 },
  price: { minHeight: 40, minWidth: 92, borderRadius: radius.input, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  track: { height: 6, borderRadius: 3, backgroundColor: color.surface.track, overflow: "hidden" },
  trackFill: { height: 6, borderRadius: 3, backgroundColor: color.brand.primary },
});
