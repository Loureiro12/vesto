import { Image } from "expo-image";
import { Redirect, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { track } from "@/lib/analytics";
import { usePlanUsage, usePurchase } from "@/lib/api";
import { annualSaving, buyPackage, restorePurchases, useStore } from "@/lib/purchases";
import { Button, InfoBox } from "@/ui/kit";
import { FooterLink, pw, pwText } from "@/ui/paywall";

// Oferta do primeiro acesso: abre uma única vez por conta, depois do primeiro
// login ou cadastro (quem decide é lib/first-offer.ts). Preço, desconto e teste
// grátis vêm sempre da loja; sem teste disponível, a tela não fala em dias grátis.

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;

type Choice = "annual" | "monthly";

const ICONS = {
  unlock: "M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2",
  hanger: "M9.8 7.2a2.2 2.2 0 1 1 3.2 2c-.7.4-1 .8-1 1.6M12 10.8l9 6c.8.6.4 1.7-.6 1.7H3.6c-1 0-1.4-1.1-.6-1.7z",
  calendar: "M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7",
  close: "M5 5l14 14M19 5L5 19",
} as const;

function Icon({ name, stroke, size = 20 }: { name: keyof typeof ICONS; stroke: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={ICONS[name]} stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const STEP_STYLE = [
  { icon: "unlock", background: pw.forest, stroke: pw.white },
  { icon: "hanger", background: pw.sand, stroke: pw.charcoal },
  { icon: "calendar", background: pw.selectedBg, stroke: pw.forest },
] as const;

const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

export default function FirstOffer() {
  const insets = useSafeAreaInsets();
  // O título ocupa duas linhas: em telas estreitas a letra diminui para não virar três.
  const titleSize = Math.min(28, Math.floor((useWindowDimensions().width - 48) / 12));
  const usage = usePlanUsage();
  const store = useStore();
  const purchase = usePurchase();
  const [choice, setChoice] = useState<Choice>("annual");
  const busy = purchase.isPending;

  useEffect(() => {
    track("first_offer_view");
  }, []);

  const packages = store.data ? { annual: store.data.annual, monthly: store.data.monthly } : null;
  const key: Choice | null = packages ? (packages[choice] ? choice : packages.annual ? "annual" : packages.monthly ? "monthly" : null) : null;
  const selected = packages && key ? packages[key] : null;
  // Sem planos à venda não há oferta: segue para o app.
  if (!store.data || !packages || !selected || !key) return store.isLoading ? null : <Redirect href="/" />;

  const trial = store.data.trial[key];
  const saving = annualSaving(packages.annual, packages.monthly);
  const price = selected.product.priceString;
  const period = key === "annual" ? "ano" : "mês";
  const plano = key === "annual" ? "anual" : "mensal";
  const days = trial ? parseInt(trial, 10) : 0;

  const steps = trial
    ? [
        { title: "Hoje", detail: "Tudo do Premium liberado" },
        { title: `Durante os ${days} dias`, detail: "Monte looks e cancele quando quiser" },
        { title: `Dia ${days}`, detail: `Começa o plano ${plano}, de ${price}` },
      ]
    : [
        { title: "Hoje", detail: `Tudo do Premium liberado, por ${price}` },
        { title: key === "annual" ? "Durante o ano" : "Durante o mês", detail: "Monte looks e cancele quando quiser" },
        { title: key === "annual" ? "Todo ano" : "Todo mês", detail: `O plano renova por ${price}` },
      ];

  const dismiss = () => {
    if (busy) return;
    track("first_offer_dismiss");
    close();
  };

  const select = (next: Choice) => {
    if (busy || next === key) return;
    setChoice(next);
    track("plan_select", { plano: next === "annual" ? "anual" : "mensal", origem: "primeiro_acesso" });
  };

  const subscribe = () =>
    purchase.mutate(() => buyPackage(selected), {
      onSuccess: (bought) => {
        if (!bought) return;
        track(trial ? "start_trial" : "subscribe", { plano, origem: "primeiro_acesso" });
        router.replace("/premium-welcome?from=first-offer");
      },
    });

  const restore = () => {
    if (busy) return;
    purchase.mutate(restorePurchases, {
      onSuccess: async () => {
        const { data } = await usage.refetch();
        if (data?.plan === "PREMIUM") {
          Alert.alert("Tudo certo", "O seu Premium está ativo.");
          close();
        } else Alert.alert("Compras conferidas", "Não encontramos uma assinatura ativa nesta conta da loja.");
      },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: pw.forest }}>
      <StatusBar style="light" />
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        {/* A arte ocupa o que sobra da altura: em telas baixas ela encolhe antes de a tela precisar rolar. */}
        <View style={[styles.hero, { paddingTop: insets.top }]}>
          <Image source={require("../../../assets/premium/look.png")} contentFit="contain" style={styles.art} accessible={false} />
          <Pressable testID="first-offer-close" accessibilityRole="button" accessibilityLabel="Fechar" onPress={dismiss} style={[styles.close, { top: insets.top }]}>
            <Icon name="close" stroke={pw.white} size={22} />
          </Pressable>
        </View>

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Text testID="first-offer-title" accessibilityRole="header" style={[pwText.titleMd, { fontSize: titleSize }]}>
            {trial ? `Um look para cada ocasião. ${days} dias sem pagar.` : `Um look para cada ocasião, ${key === "annual" ? "o ano todo" : "todo mês"}.`}
          </Text>

          <View testID="first-offer-timeline" style={styles.timeline}>
            {steps.map((step, index) => {
              const look = STEP_STYLE[index]!;
              return (
                <View key={look.icon} style={styles.step}>
                  {index < steps.length - 1 && <View style={styles.line} />}
                  <View style={[styles.stepIcon, { backgroundColor: look.background }]}>
                    <Icon name={look.icon} stroke={look.stroke} size={18} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={pwText.itemStrong}>{step.title}</Text>
                    <Text style={pwText.support}>{step.detail}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View accessibilityRole="radiogroup" style={styles.options}>
            {(["annual", "monthly"] as const).map((option) => {
              const item = packages[option];
              if (!item) return null;
              const active = option === key;
              const perMonth = option === "annual" ? item.product.pricePerMonthString : item.product.priceString;
              const optionTrial = store.data.trial[option];
              return (
                <Pressable
                  key={option}
                  testID={`first-offer-${option}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => select(option)}
                  style={[styles.option, active && styles.optionActive]}
                >
                  <View style={styles.optionTop}>
                    <Text style={pwText.itemStrong}>{option === "annual" ? "Anual" : "Mensal"}</Text>
                    {option === "annual" && saving !== null && (
                      <View style={styles.badge} accessible accessibilityLabel={`Economize ${saving}%`}>
                        <Text style={[pwText.supportStrong, { fontSize: 12, lineHeight: 15, color: pw.white }]}>-{saving}%</Text>
                      </View>
                    )}
                  </View>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={pwText.price}>
                    {perMonth ?? item.product.priceString}
                    <Text style={[pwText.support, { letterSpacing: 0 }]}>{perMonth ? " /mês" : " /ano"}</Text>
                  </Text>
                  <Text style={pwText.support}>
                    {option === "annual"
                      ? `${item.product.priceString} por ano`
                      : (optionTrial ?? (store.data.trial.annual ? "Sem teste grátis" : "Cobrado todo mês"))}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {purchase.error && (
            <View style={{ marginBottom: 14 }}>
              <InfoBox tone="error">{purchase.error.message}</InfoBox>
            </View>
          )}

          <Button
            testID="first-offer-subscribe"
            label={trial ? `Começar ${trial}` : `Assinar por ${price} por ${period}`}
            loading={busy}
            onPress={subscribe}
            style={{ minHeight: 56, borderRadius: pw.radiusButton }}
          />
          <Text testID="first-offer-terms" style={[pwText.support, { textAlign: "center", marginTop: 4 }]}>
            {trial ? `Depois, ${price} por ${period}. ` : `Cobrança hoje e a cada ${period}. `}Cancele quando quiser.
          </Text>

          <Pressable testID="first-offer-free" accessibilityRole="button" onPress={dismiss} style={styles.free}>
            <Text style={[pwText.itemStrong, { color: pw.forest, textDecorationLine: "underline" }]}>Continuar com o plano grátis</Text>
          </Pressable>

          <View style={styles.links}>
            <FooterLink testID="first-offer-restore" label="Restaurar compras" onPress={restore} />
            {TERMS_URL && <FooterLink label="Termos" onPress={() => void Linking.openURL(TERMS_URL)} />}
            {PRIVACY_URL && <FooterLink label="Privacidade" onPress={() => void Linking.openURL(PRIVACY_URL)} />}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const ICON = 34;

const styles = StyleSheet.create({
  hero: { flexGrow: 1, flexShrink: 0, minHeight: 140, alignItems: "center", paddingBottom: 4 },
  art: { flex: 1, width: "100%", maxHeight: 300 },
  close: { position: "absolute", right: 12, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sheet: { backgroundColor: pw.ivory, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 24, paddingHorizontal: 24 },
  timeline: { marginTop: 16, gap: 12 },
  step: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 38 },
  stepIcon: { width: ICON, height: ICON, borderRadius: ICON / 2, alignItems: "center", justifyContent: "center" },
  // Vai do centro de um passo ao centro do próximo, por baixo dos círculos.
  line: { position: "absolute", left: ICON / 2 - 1, top: "50%", height: "100%", marginBottom: -12, width: 2, backgroundColor: pw.sand },
  options: { flexDirection: "row", gap: 10, marginTop: 18, marginBottom: 20 },
  // A borda tem sempre 2 px, para o cartão não se mexer ao selecionar.
  option: { flex: 1, gap: 2, paddingVertical: 12, paddingHorizontal: 13, borderRadius: pw.radiusCard, borderWidth: 2, borderColor: pw.cardBorder, backgroundColor: pw.white },
  optionActive: { borderColor: pw.forest, backgroundColor: pw.selectedBg },
  optionTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 20 },
  badge: { backgroundColor: pw.forest, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  free: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 8 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 16, marginTop: 4 },
});
