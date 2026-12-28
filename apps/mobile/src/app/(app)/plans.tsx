import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { PLAN_LIMITS, type PlanUsage } from "@vesto/domain";
import { track } from "@/lib/analytics";
import { usePlanUsage, usePurchase } from "@/lib/api";
import { annualSaving, buyPackage, buyProduct, loadStore, managementUrl, purchasesAvailable, restorePurchases, type Store } from "@/lib/purchases";
import { Sheet, Tag } from "@/ui/forms";
import { Button, Card, InfoBox, Row, Screen, Skeleton } from "@/ui/kit";
import { CheckIcon, ChevronLeftIcon, pw, pwText } from "@/ui/paywall";
import { color, radius, typography } from "@/ui/theme";

// Planos. No plano Grátis é a tela de assinatura: três benefícios, a escolha
// entre anual e mensal e o botão fixo na base, com os créditos do provador mais
// abaixo. Para quem já é Premium, mostra a situação da assinatura, o uso do mês
// e os créditos. A compra é feita pela loja; o plano só muda depois que o
// servidor confere a compra.

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;

const P = PLAN_LIMITS.PREMIUM;
const F = PLAN_LIMITS.FREE;

/** Os três benefícios da tela de assinatura, com o que o Grátis oferece. */
const HIGHLIGHTS: { title: string; free: number }[] = [
  { title: `${P.generationsPerMonth} looks por mês`, free: F.generationsPerMonth },
  { title: `${P.previewsPerMonth} prévias no provador por mês`, free: F.previewsTrial },
  { title: `${P.wishAnalysesPerMonth} análises de compra por mês`, free: F.wishAnalysesPerMonth },
];

/** Tudo o que o Premium inclui, em linguagem de uso, com o que o Grátis oferece ao lado. */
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

function money(value: number, currency: string): string | null {
  try {
    return value.toLocaleString("pt-BR", { style: "currency", currency });
  } catch {
    return null;
  }
}

const date = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

type Choice = "annual" | "monthly";
/** `done` é o texto do aviso ou o que fazer depois da compra. */
type Run = (action: () => Promise<boolean | void>, done: string | (() => void)) => void;

export default function Plans() {
  const usage = usePlanUsage();
  const available = purchasesAvailable();
  const store = useQuery({ queryKey: ["store"], queryFn: loadStore, enabled: available, staleTime: 5 * 60 * 1000 });
  const purchase = usePurchase();
  const premium = usage.data?.plan === "PREMIUM";

  useEffect(() => {
    track("plans_view");
  }, []);

  // A compra fica aqui, e não em cada versão da tela: quando o plano vira
  // Premium a versão do Grátis sai de cena, e o que vem depois da compra
  // (boas-vindas) não pode se perder com ela.
  const run: Run = (action, done) =>
    purchase.mutate(action, {
      onSuccess: (bought) => {
        if (!bought) return;
        if (typeof done === "string") Alert.alert("Tudo certo", done);
        else done();
      },
    });

  const shared = { store: store.data, usage: usage.data, run, busy: purchase.isPending, error: purchase.error?.message ?? null, available };
  return premium ? (
    <Member {...shared} loading={usage.isLoading} />
  ) : (
    <Offer {...shared} storeLoading={store.isLoading} storeFailed={store.isError} />
  );
}

type Shared = { store: Store | undefined; usage: PlanUsage | undefined; run: Run; busy: boolean; error: string | null; available: boolean };

/** Tela de assinatura, para quem está no plano Grátis. */
function Offer({ store, usage, run, busy, error, available, storeLoading, storeFailed }: Shared & { storeLoading: boolean; storeFailed: boolean }) {
  const [choice, setChoice] = useState<Choice>("annual");
  const [details, setDetails] = useState(false);

  const packages = store ? { annual: store.annual, monthly: store.monthly } : null;
  const key: Choice | null = packages ? (packages[choice] ? choice : packages.annual ? "annual" : packages.monthly ? "monthly" : null) : null;
  const selected: PurchasesPackage | null = packages && key ? packages[key] : null;
  const trial = store && key ? store.trial[key] : null;
  const saving = packages ? annualSaving(packages.annual, packages.monthly) : null;
  const period = key === "annual" ? "ano" : "mês";

  const select = (next: Choice) => {
    if (next === key) return;
    setChoice(next);
    track("plan_select", { plano: next === "annual" ? "anual" : "mensal" });
  };

  const subscribe = () => {
    if (!selected || !key) return;
    const plano = key === "annual" ? "anual" : "mensal";
    const event = trial ? "start_trial" : "subscribe";
    run(
      () => buyPackage(selected),
      () => {
        track(event, { plano });
        router.push("/premium-welcome");
      },
    );
  };

  return (
    <Screen
      footer={
        <View style={{ gap: 10, alignItems: "center" }}>
          {selected && (
            <>
              <Button
                testID="plans-subscribe"
                label={trial ? `Começar ${trial}` : `Assinar por ${selected.product.priceString} por ${period}`}
                loading={busy}
                onPress={subscribe}
                style={{ alignSelf: "stretch", borderRadius: pw.radiusButton }}
              />
              <Text testID="plans-terms" style={[pwText.support, { textAlign: "center" }]}>
                {trial ? `Depois, ${selected.product.priceString} por ${period}. ` : `Cobrança hoje e a cada ${period}. `}Cancele quando quiser.
              </Text>
            </>
          )}
          <View style={styles.links}>
            {available && (
              <FooterLink
                testID="plans-restore"
                label="Restaurar compras"
                onPress={() => {
                  if (!busy) run(restorePurchases, "Compras conferidas.");
                }}
              />
            )}
            {TERMS_URL && <FooterLink label="Termos" onPress={() => void Linking.openURL(TERMS_URL)} />}
            {PRIVACY_URL && <FooterLink label="Privacidade" onPress={() => void Linking.openURL(PRIVACY_URL)} />}
          </View>
        </View>
      }
    >
      <View>
        <Pressable testID="nav-back" accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}>
          <ChevronLeftIcon />
        </Pressable>
        <Text style={pwText.label}>Vestory Premium</Text>
        <Text accessibilityRole="header" style={[pwText.titleMd, { marginTop: 8 }]}>
          Mais looks, sem esperar o mês virar
        </Text>

        <View style={styles.highlights}>
          {HIGHLIGHTS.map((item, index) => (
            <View key={item.title} style={[styles.highlight, index > 0 && { borderTopWidth: 1, borderTopColor: pw.divider }]}>
              <CheckIcon />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={pwText.itemStrong}>{item.title}</Text>
                <Text style={pwText.support}>No Grátis: {item.free}</Text>
              </View>
            </View>
          ))}
        </View>

        <Pressable testID="plans-details" accessibilityRole="button" onPress={() => setDetails(true)} style={styles.detailsLink}>
          <Text style={[pwText.item, { fontSize: 14, color: pw.forest, textDecorationLine: "underline" }]}>Ver tudo o que está incluído</Text>
        </Pressable>

        {!available && <InfoBox>As compras não estão disponíveis nesta versão do app. Atualize o Vestory pela loja para assinar.</InfoBox>}
        {available && storeLoading && <Skeleton style={{ height: 220, borderRadius: pw.radiusCard }} />}
        {available && storeFailed && <InfoBox tone="error">Não conseguimos carregar os preços. Verifique a conexão e abra esta tela de novo.</InfoBox>}

        {packages && store && key && (
          <View style={{ gap: 10 }}>
            {(["annual", "monthly"] as const).map((option) => {
              const item = packages[option];
              if (!item) return null;
              const active = option === key;
              const optionTrial = store.trial[option];
              const perMonth = option === "annual" ? item.product.pricePerMonthString : item.product.priceString;
              return (
                <Pressable
                  key={option}
                  testID={`plans-${option}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => select(option)}
                  style={[styles.option, active && styles.optionActive]}
                >
                  <View style={[styles.radio, active && styles.radioActive]} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <Text style={pwText.itemStrong}>{option === "annual" ? "Anual" : "Mensal"}</Text>
                      {option === "annual" && saving !== null && (
                        <View style={styles.badge}>
                          <Text style={{ fontFamily: typography.tag.fontFamily, fontSize: 12, color: pw.white }}>Economize {saving}%</Text>
                        </View>
                      )}
                    </View>
                    <Text style={pwText.price}>{perMonth ? `${perMonth} por mês` : `${item.product.priceString} por ano`}</Text>
                    <Text style={pwText.support}>
                      {option === "annual"
                        ? perMonth
                          ? `${item.product.priceString} cobrados uma vez por ano`
                          : "Uma cobrança por ano"
                        : !optionTrial && store.trial.annual
                          ? "Cobrado todo mês, sem período de teste"
                          : "Cobrado todo mês"}
                    </Text>
                    {optionTrial && (
                      <Text testID={`plans-${option}-trial`} style={pwText.supportStrong}>
                        {optionTrial} para novos assinantes
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {selected && trial && (
          <View testID="plans-timeline" style={styles.timeline}>
            <View style={[styles.step, { borderLeftColor: pw.forest }]}>
              <Text style={pwText.itemStrong}>Hoje</Text>
              <Text style={pwText.support}>Acesso completo, sem pagar</Text>
            </View>
            <View style={[styles.step, { borderLeftColor: pw.sand }]}>
              <Text style={pwText.itemStrong}>Dia {parseInt(trial, 10)}</Text>
              <Text style={pwText.support}>Cobrança de {selected.product.priceString}</Text>
            </View>
          </View>
        )}

        {error && (
          <View style={{ marginTop: 14 }}>
            <InfoBox tone="error">{error}</InfoBox>
          </View>
        )}

        {store && store.credits.length > 0 && (
          <View style={{ marginTop: 28 }}>
            <Credits store={store} usage={usage} run={run} busy={busy} />
          </View>
        )}
      </View>

      <Sheet visible={details} onClose={() => setDetails(false)}>
        <Text accessibilityRole="header" style={pwText.titleMd}>
          Tudo o que o Premium inclui
        </Text>
        <View>
          {BENEFITS.map((benefit, index) => (
            <View key={benefit.title} style={[styles.highlight, index > 0 && { borderTopWidth: 1, borderTopColor: pw.divider }]}>
              <CheckIcon />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={pwText.itemStrong}>{benefit.title}</Text>
                <Text style={pwText.support}>No Grátis: {benefit.free}</Text>
              </View>
            </View>
          ))}
        </View>
        <Button testID="plans-details-close" variant="secondary" label="Fechar" onPress={() => setDetails(false)} />
      </Sheet>
    </Screen>
  );
}

function FooterLink({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="link" hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }} onPress={onPress} style={{ minHeight: 28, justifyContent: "center" }}>
      <Text style={[pwText.support, { textDecorationLine: "underline" }]}>{label}</Text>
    </Pressable>
  );
}

/** Pacotes avulsos de prévias do provador, para os dois planos. */
function Credits({ store, usage, run, busy }: { store: Store; usage: PlanUsage | undefined; run: Run; busy: boolean }) {
  const cheapest = Math.min(...store.credits.map((pack) => pack.product.price / pack.credits));
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>Créditos do provador</Text>
      <Text style={[typography.bodyMd, { color: color.text.secondary }]}>
        Para ver mais looks no seu corpo além do que o plano inclui. Cada crédito vale uma prévia, a compra é avulsa (não é assinatura) e os
        créditos não vencem.
        {usage ? ` Você tem ${usage.tryon.credits} ${usage.tryon.credits === 1 ? "crédito" : "créditos"}.` : ""}
      </Text>
      {store.credits.map((pack) => {
        const unit = pack.product.price / pack.credits;
        const each = money(unit, pack.product.currencyCode);
        const best = store.credits.length > 1 && unit === cheapest;
        return (
          <Pressable
            key={pack.product.identifier}
            testID={`plans-credits-${pack.credits}`}
            accessibilityRole="button"
            accessibilityLabel={`Comprar ${pack.credits} prévias por ${pack.product.priceString}`}
            disabled={busy}
            onPress={() => run(() => buyProduct(pack.product), `${pack.credits} créditos adicionados.`)}
            style={({ pressed }) => [styles.pack, pressed && styles.packPressed]}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <Text style={[typography.titleSection, { color: color.text.primary }]}>{pack.credits} prévias</Text>
                {best && <Tag label="Melhor preço" />}
              </View>
              {each && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{each} por prévia</Text>}
            </View>
            <View style={styles.packPrice}>
              <Text style={[typography.button, { fontSize: 14, color: color.text.onPrimary }]}>{pack.product.priceString}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Tela de quem já é Premium: situação da assinatura, uso do mês e créditos. */
function Member({ store, usage, run, busy, error, available, loading }: Shared & { loading: boolean }) {
  const subscription = usage?.subscription ?? null;

  const manage = async () => {
    const url = await managementUrl();
    if (url) void Linking.openURL(url);
    else Alert.alert("Gerenciar assinatura", "Abra a sua conta na loja de aplicativos, em Assinaturas, para alterar ou cancelar.");
  };

  const status = (): string => {
    if (!subscription?.period_ends_at || (subscription.plan !== "PREMIUM" && subscription.courtesy_until)) {
      return subscription?.courtesy_until ? `Premium de cortesia até ${date(subscription.courtesy_until)}.` : "Você é Premium.";
    }
    const end = date(subscription.period_ends_at);
    if (subscription.status === "GRACE") return `Não conseguimos cobrar a renovação. Atualize o pagamento na loja até ${end} para manter o Premium.`;
    if (subscription.status === "TRIAL" && subscription.will_renew) return `Teste grátis até ${end}. Depois, a assinatura é cobrada automaticamente.`;
    return subscription.will_renew ? `Premium ativo. Renova em ${end}.` : `Assinatura cancelada. O Premium vale até ${end}.`;
  };

  const meters: { label: string; used: number; limit: number }[] = usage
    ? [
        ...(usage.limits.items === null ? [] : [{ label: "Peças no guarda-roupa", used: usage.items, limit: usage.limits.items }]),
        { label: "Gerações de looks", used: usage.used.GENERATION, limit: usage.limits.generationsPerMonth },
        { label: "Análises de compra", used: usage.used.WISH_ANALYSIS, limit: usage.limits.wishAnalysesPerMonth },
        { label: "Prévias no provador", used: usage.tryon.included.used, limit: usage.tryon.included.limit },
      ]
    : [];

  return (
    <Screen title="Planos" leading="back" onLeading={() => router.back()}>
      <View style={styles.hero}>
        <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>Seu plano</Text>
        <Text accessibilityRole="header" style={[typography.headingMd, { color: color.text.onPrimary }]}>
          Você é Premium
        </Text>
        <Text style={[typography.bodyMd, { color: color.text.onPrimaryMuted }]}>{loading ? "…" : status()}</Text>
        <Text testID="plans-current" style={[typography.bodySm, { color: color.text.onPrimaryMuted, marginTop: 4 }]}>
          Plano atual: Premium
        </Text>
      </View>

      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>
          O seu Premium inclui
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
              </View>
            </View>
          ))}
        </Card>
      </View>

      {!available && <InfoBox>As compras não estão disponíveis nesta versão do app. Atualize o Vestory pela loja para comprar créditos.</InfoBox>}

      {meters.length > 0 && (
        <View style={{ gap: 12 }}>
          <Text accessibilityRole="header" style={[typography.titleSection, { color: color.text.primary }]}>
            Seu uso no plano Premium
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
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>Os limites mensais voltam a zero no dia 1º de cada mês.</Text>
          </Card>
        </View>
      )}

      {store && store.credits.length > 0 && <Credits store={store} usage={usage} run={run} busy={busy} />}

      {error && <InfoBox tone="error">{error}</InfoBox>}

      <Card>
        {subscription?.plan === "PREMIUM" && <Row testID="plans-manage" label="Gerenciar ou cancelar assinatura" value="" onPress={() => void manage()} />}
        {available && (
          <Row
            testID="plans-restore"
            label="Restaurar compras"
            value=""
            onPress={() => {
              if (!busy) run(restorePurchases, "Compras conferidas.");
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
  // Tela de assinatura (plano Grátis).
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -6, marginBottom: 4 },
  highlights: { backgroundColor: pw.white, borderWidth: 1, borderColor: pw.cardBorder, borderRadius: pw.radiusCard, paddingVertical: 4, paddingHorizontal: 16, marginTop: 20 },
  highlight: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  detailsLink: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginVertical: 2 },
  // A borda tem sempre 2 px, para o cartão não se mexer ao selecionar.
  option: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: pw.radiusCard, borderWidth: 2, borderColor: pw.cardBorder, backgroundColor: pw.white },
  optionActive: { borderColor: pw.forest, backgroundColor: pw.selectedBg },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: pw.radioOff, backgroundColor: pw.white },
  radioActive: { borderColor: pw.forest, borderWidth: 7 },
  badge: { backgroundColor: pw.forest, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  timeline: { flexDirection: "row", gap: 10, marginTop: 14 },
  step: { flex: 1, borderLeftWidth: 2, paddingLeft: 12, gap: 2 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 16 },
  // Créditos do provador.
  pack: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: radius.card, borderWidth: 2, borderColor: color.border.default, backgroundColor: color.background.surface },
  packPressed: { borderColor: color.brand.primary, backgroundColor: color.surface.selected },
  packPrice: { minHeight: 40, minWidth: 92, borderRadius: radius.input, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  // Tela de quem já é Premium.
  hero: { backgroundColor: color.brand.primary, borderRadius: radius.cardLg, padding: 20, gap: 6 },
  benefit: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  check: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center", marginTop: 1 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border.default },
  strong: { color: color.text.primary, fontFamily: typography.titleSection.fontFamily },
  track: { height: 6, borderRadius: 3, backgroundColor: color.surface.track, overflow: "hidden" },
  trackFill: { height: 6, borderRadius: 3, backgroundColor: color.brand.primary },
});
