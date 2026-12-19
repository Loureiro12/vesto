import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { PLAN_LIMITS, type PlanLimits } from "@vesto/domain";
import { usePlanUsage, usePurchase } from "@/lib/api";
import { buyPackage, buyProduct, loadStore, managementUrl, purchasesAvailable, restorePurchases } from "@/lib/purchases";
import { Tag } from "@/ui/forms";
import { Button, Card, InfoBox, Row, Screen, Skeleton } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Planos: o que o Grátis e o Premium incluem, assinatura e créditos do
// provador. A compra é feita pela loja; o plano só muda depois que o servidor
// confere a compra.

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;

const perMonth = (n: number) => `${n} por mês`;
const COMPARISON: { label: string; value: (limits: PlanLimits) => string }[] = [
  { label: "Peças no guarda-roupa", value: (l) => (l.items === null ? "Sem limite" : `Até ${l.items}`) },
  { label: "Gerações de looks", value: (l) => perMonth(l.generationsPerMonth) },
  { label: "Análises de compra", value: (l) => perMonth(l.wishAnalysesPerMonth) },
  { label: "Buscas em lojas", value: (l) => perMonth(l.storeSearchesPerMonth) },
  { label: "Análises do guarda-roupa", value: (l) => perMonth(l.wardrobeAnalysesPerMonth) },
  { label: "Provador virtual", value: (l) => (l.previewsPerMonth === null ? `${l.previewsTrial} para experimentar` : perMonth(l.previewsPerMonth)) },
];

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

  return (
    <Screen title="Planos" leading="back" onLeading={() => router.back()}>
      <View style={styles.hero}>
        <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>Seu plano</Text>
        <Text testID="plans-current" style={[typography.headingMd, { color: color.text.onPrimary }]}>
          {premium ? "Premium" : "Grátis"}
        </Text>
        <Text style={[typography.bodyMd, { color: color.text.onPrimaryMuted }]}>{usage.isLoading ? "…" : status()}</Text>
      </View>

      <Card style={{ paddingVertical: 14 }}>
        <View style={styles.tableRow}>
          <Text style={[typography.bodySm, styles.feature, { color: color.text.secondary }]}> </Text>
          <Text style={[typography.bodySm, styles.cell, { color: color.text.secondary }]}>Grátis</Text>
          <Text style={[typography.bodySm, styles.cell, styles.strong]}>Premium</Text>
        </View>
        {COMPARISON.map((row) => (
          <View key={row.label} style={[styles.tableRow, styles.divider]}>
            <Text style={[typography.bodyMd, styles.feature, { color: color.text.primary }]}>{row.label}</Text>
            <Text style={[typography.bodySm, styles.cell, { color: color.text.secondary }]}>{row.value(PLAN_LIMITS.FREE)}</Text>
            <Text style={[typography.bodySm, styles.cell, styles.strong]}>{row.value(PLAN_LIMITS.PREMIUM)}</Text>
          </View>
        ))}
      </Card>

      {!available && (
        <InfoBox>As compras não estão disponíveis nesta versão do app. Atualize o Vestory pela loja para assinar.</InfoBox>
      )}
      {available && store.isLoading && <Skeleton style={{ height: 120, borderRadius: radius.card }} />}
      {available && store.isError && (
        <InfoBox tone="error">Não conseguimos carregar os preços. Verifique a conexão e abra esta tela de novo.</InfoBox>
      )}

      {!premium && packages && selected && (
        <View style={{ gap: 10 }}>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>Assinar o Premium</Text>
          {(["annual", "monthly"] as const).map((key) => {
            const option = packages[key];
            if (!option) return null;
            const active = option === selected;
            const monthly = key === "annual" ? option.product.pricePerMonthString : null;
            const trial = freeTrial(option);
            return (
              <Pressable
                key={key}
                testID={`plans-${key}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setChoice(key)}
                style={[styles.option, active && styles.optionActive]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={[typography.titleSection, { color: color.text.primary }]}>{key === "annual" ? "Anual" : "Mensal"}</Text>
                    {key === "annual" && packages.monthly && <Tag label="Mais econômico" tone="dark" />}
                  </View>
                  <Text style={[typography.bodySm, { color: color.text.secondary }]}>
                    {key === "annual"
                      ? `${option.product.priceString} por ano${monthly ? ` (${monthly} por mês)` : ""}`
                      : `${option.product.priceString} por mês`}
                  </Text>
                  {trial && (
                    <Text testID={`plans-${key}-trial`} style={[typography.bodySm, styles.strong]}>
                      {trial} para novos assinantes
                    </Text>
                  )}
                </View>
                <View style={[styles.radio, active && styles.radioActive]} />
              </Pressable>
            );
          })}
          <Button
            testID="plans-subscribe"
            label={freeTrial(selected) ? `Começar ${freeTrial(selected)}` : "Assinar o Premium"}
            loading={purchase.isPending}
            onPress={() => run(() => buyPackage(selected), "Seu Premium já está ativo.")}
          />
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>
            {freeTrial(selected) ? `Depois do teste, ${selected.product.priceString} são cobrados automaticamente, se você não cancelar antes. ` : ""}
            A assinatura renova automaticamente pelo mesmo valor até você cancelar. Cancele quando quiser na sua conta da loja, até 24 horas antes
            da renovação.
          </Text>
        </View>
      )}

      {store.data && store.data.credits.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text style={[typography.titleSection, { color: color.text.primary }]}>Créditos do provador</Text>
          <Text style={[typography.bodyMd, { color: color.text.secondary }]}>
            Cada crédito vale uma prévia além do que o seu plano inclui. Os créditos não vencem.
            {usage.data ? ` Você tem ${usage.data.tryon.credits}.` : ""}
          </Text>
          <Card>
            {store.data.credits.map((pack, index) => (
              <Row
                key={pack.product.identifier}
                testID={`plans-credits-${pack.credits}`}
                last={index === store.data.credits.length - 1}
                label={`${pack.credits} prévias`}
                value={pack.product.priceString}
                onPress={() => {
                  if (!purchase.isPending) run(() => buyProduct(pack.product), `${pack.credits} créditos adicionados.`);
                }}
              />
            ))}
          </Card>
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
  hero: { backgroundColor: color.brand.primary, borderRadius: radius.card, padding: 18, gap: 4 },
  tableRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border.default },
  feature: { flex: 1.4 },
  cell: { flex: 1, textAlign: "right" },
  strong: { color: color.text.primary, fontFamily: typography.titleSection.fontFamily },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.background.primary,
  },
  optionActive: { borderColor: color.brand.primary, borderWidth: 2, padding: 15 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color.border.default },
  radioActive: { borderColor: color.brand.primary, borderWidth: 7 },
});
