import { router } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { track } from "@/lib/analytics";
import type { usePurchase } from "@/lib/api";
import type { PlanChoice } from "@/lib/paywall";
import { annualSaving, buyPackage, type Store } from "@/lib/purchases";
import { FooterLink, pw, pwText } from "./paywall";

// Escolha entre anual e mensal, com os textos do botão e da cobrança. Usada na
// oferta do primeiro acesso e no painel de limites. Preço, desconto e teste
// grátis vêm sempre da loja.

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;

export const planName = (plan: PlanChoice) => (plan === "annual" ? "anual" : "mensal");

/** Plano escolhido e os textos dele. null enquanto não há planos à venda. */
export function usePlanChoice(store: Store | undefined, origem: string) {
  const [choice, setChoice] = useState<PlanChoice>("annual");
  const other: PlanChoice = choice === "annual" ? "monthly" : "annual";
  const plan = store?.[choice] ? choice : store?.[other] ? other : null;
  const selected = store && plan ? store[plan] : null;
  if (!store || !plan || !selected) return null;
  const trial = store.trial[plan];
  const price = selected.product.priceString;
  const period = plan === "annual" ? "ano" : "mês";
  return {
    plan,
    trial,
    price,
    period,
    cta: trial ? `Começar ${trial}` : `Assinar por ${price} por ${period}`,
    terms: `${trial ? `Depois, ${price} por ${period}` : `Cobrança hoje e a cada ${period}`}. Cancele quando quiser.`,
    select: (next: PlanChoice) => {
      if (next === plan) return;
      setChoice(next);
      track("plan_select", { plano: planName(next), origem });
    },
    subscribe: (purchase: ReturnType<typeof usePurchase>, done: (bought: boolean) => void) =>
      purchase.mutate(() => buyPackage(selected), {
        onSuccess: (bought) => {
          if (bought) track(trial ? "start_trial" : "subscribe", { plano: planName(plan), origem });
          done(bought);
        },
      }),
  };
}

export type ChosenPlan = NonNullable<ReturnType<typeof usePlanChoice>>;

export function PlanOptions({ store, choice, disabled, testID }: { store: Store; choice: ChosenPlan; disabled: boolean; testID: string }) {
  const saving = annualSaving(store.annual, store.monthly);
  return (
    <View accessibilityRole="radiogroup" style={styles.options}>
      {(["annual", "monthly"] as const).map((option) => {
        const item = store[option];
        if (!item) return null;
        const active = option === choice.plan;
        const perMonth = option === "annual" ? item.product.pricePerMonthString : item.product.priceString;
        return (
          <Pressable
            key={option}
            testID={`${testID}-${option}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => choice.select(option)}
            style={[styles.option, active && styles.optionActive]}
          >
            <View style={styles.optionTop}>
              <Text style={pwText.itemStrong}>{option === "annual" ? "Anual" : "Mensal"}</Text>
              {option === "annual" && saving !== null && (
                <View accessible accessibilityLabel={`Economize ${saving}%`}>
                  <Badge label={`-${saving}%`} />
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
                : (store.trial.monthly ?? (store.trial.annual ? "Sem teste grátis" : "Cobrado todo mês"))}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Selo verde pequeno: desconto, "Melhor preço", "Usa agora". */
export function Badge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Text style={[pwText.supportStrong, { fontSize: 12, lineHeight: 15, color: pw.white }]}>{label}</Text>
    </View>
  );
}

/** Restaurar (quando há assinatura em jogo), termos e privacidade. */
export function LegalLinks({ onRestore, testID }: { onRestore?: () => void; testID: string }) {
  return (
    <View style={styles.links}>
      {onRestore && <FooterLink testID={`${testID}-restore`} label="Restaurar compras" onPress={onRestore} />}
      {TERMS_URL && <FooterLink label="Termos" onPress={() => void Linking.openURL(TERMS_URL)} />}
      {PRIVACY_URL && <FooterLink label="Privacidade" onPress={() => void Linking.openURL(PRIVACY_URL)} />}
    </View>
  );
}

/** Boas-vindas ao Premium, para quem assinou fora da tela de planos. */
export const openWelcome = (from: "first-offer" | "sheet") =>
  from === "first-offer" ? router.replace("/premium-welcome?from=first-offer") : router.push("/premium-welcome?from=sheet");

const styles = StyleSheet.create({
  options: { flexDirection: "row", gap: 10 },
  // A borda tem sempre 2 px, para o cartão não se mexer ao selecionar.
  option: { flex: 1, gap: 2, paddingVertical: 12, paddingHorizontal: 13, borderRadius: pw.radiusCard, borderWidth: 2, borderColor: pw.cardBorder, backgroundColor: pw.white },
  optionActive: { borderColor: pw.forest, backgroundColor: pw.selectedBg },
  optionTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 20 },
  badge: { alignSelf: "flex-start", backgroundColor: pw.forest, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 16 },
});
