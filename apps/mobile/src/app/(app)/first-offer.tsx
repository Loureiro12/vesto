import { Image } from "expo-image";
import { Redirect, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { track } from "@/lib/analytics";
import { usePlanUsage, usePurchase } from "@/lib/api";
import { offerExit } from "@/lib/paywall";
import { restorePurchases, useStore } from "@/lib/purchases";
import { Button, InfoBox } from "@/ui/kit";
import { PwIcon, pw, pwText } from "@/ui/paywall";
import { LegalLinks, PlanOptions, openWelcome, planName, usePlanChoice } from "@/ui/plan-options";

// Oferta do primeiro acesso: abre uma única vez por conta, depois do primeiro
// login ou cadastro (quem decide é lib/first-offer.ts). Preço, desconto e teste
// grátis vêm sempre da loja; sem teste disponível, a tela não fala em dias grátis.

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
  const busy = purchase.isPending;

  useEffect(() => {
    track("first_offer_view");
  }, []);

  const choice = usePlanChoice(store.data, "primeiro_acesso");
  // Sem planos à venda não há oferta: segue para o app.
  if (!store.data || !choice) return store.isLoading ? null : <Redirect href="/" />;

  const { plan, trial, price } = choice;
  const annual = plan === "annual";
  const days = trial ? parseInt(trial, 10) : 0;

  const steps = trial
    ? [
        { title: "Hoje", detail: "Tudo do Premium liberado" },
        { title: `Durante os ${days} dias`, detail: "Monte looks e cancele quando quiser" },
        { title: `Dia ${days}`, detail: `Começa o plano ${planName(plan)}, de ${price}` },
      ]
    : [
        { title: "Hoje", detail: `Tudo do Premium liberado, por ${price}` },
        { title: annual ? "Durante o ano" : "Durante o mês", detail: "Monte looks e cancele quando quiser" },
        { title: annual ? "Todo ano" : "Todo mês", detail: `O plano renova por ${price}` },
      ];

  const dismiss = () => {
    if (busy) return;
    track("first_offer_dismiss");
    close();
  };

  const subscribe = () =>
    choice.subscribe(purchase, (bought) => {
      if (bought) openWelcome("first-offer");
      // Chegou até a loja e desistiu: vale a oferta menor.
      else void offerExit(plan);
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
            <PwIcon name="close" stroke={pw.white} size={22} />
          </Pressable>
        </View>

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Text testID="first-offer-title" accessibilityRole="header" style={[pwText.titleMd, { fontSize: titleSize }]}>
            {trial ? `Um look para cada ocasião. ${days} dias sem pagar.` : `Um look para cada ocasião, ${annual ? "o ano todo" : "todo mês"}.`}
          </Text>

          <View testID="first-offer-timeline" style={styles.timeline}>
            {steps.map((step, index) => {
              const look = STEP_STYLE[index]!;
              return (
                <View key={look.icon} style={styles.step}>
                  {index < steps.length - 1 && <View style={styles.line} />}
                  <View style={[styles.stepIcon, { backgroundColor: look.background }]}>
                    <PwIcon name={look.icon} stroke={look.stroke} size={18} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={pwText.itemStrong}>{step.title}</Text>
                    <Text style={pwText.support}>{step.detail}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.options}>
            <PlanOptions testID="first-offer" store={store.data} choice={choice} disabled={busy} />
          </View>

          {purchase.error && (
            <View style={{ marginBottom: 14 }}>
              <InfoBox tone="error">{purchase.error.message}</InfoBox>
            </View>
          )}

          <Button
            testID="first-offer-subscribe"
            label={choice.cta}
            loading={busy}
            onPress={subscribe}
            style={{ minHeight: 56, borderRadius: pw.radiusButton }}
          />
          <Text testID="first-offer-terms" style={[pwText.support, { textAlign: "center", marginTop: 4 }]}>
            {choice.terms}
          </Text>

          <Pressable testID="first-offer-free" accessibilityRole="button" onPress={dismiss} style={styles.free}>
            <Text style={[pwText.itemStrong, { color: pw.forest, textDecorationLine: "underline" }]}>Continuar com o plano grátis</Text>
          </Pressable>

          <View style={{ marginTop: 4 }}>
            <LegalLinks testID="first-offer" onRestore={restore} />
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
  options: { marginTop: 18, marginBottom: 20 },
  free: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 8 },
});
