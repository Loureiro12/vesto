import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PLAN_LIMITS } from "@vesto/domain";
import { track } from "@/lib/analytics";
import { useGenerationUsage } from "@/lib/api";
import { CheckIcon, pw, pwText } from "@/ui/paywall";
import { useOffer } from "@/ui/premium";

// Limite atingido: as gerações de looks do mês acabaram (o backend é quem
// aplica o limite, conforme o plano). No plano Grátis a tela compara os dois
// planos e leva à assinatura; no Premium só avisa quando a cota volta.

const P = PLAN_LIMITS.PREMIUM;
const F = PLAN_LIMITS.FREE;

const monthName = (date: Date) => date.toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });

/** Mês corrente e o dia em que a cota volta ("1º de janeiro"), no fuso do servidor (UTC). */
function period(): { month: string; renewal: string } {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { month: monthName(now), renewal: `1º de ${monthName(next)}` };
}

export default function Limit() {
  const insets = useSafeAreaInsets();
  const usage = useGenerationUsage().data;
  const { trial, perMonth } = useOffer();
  const { month, renewal } = period();
  const premium = usage?.plan === "PREMIUM";

  useEffect(() => {
    track("limit_reached", { plano: premium ? "premium" : "gratis" });
    // Uma vez por abertura da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const back = () => router.replace("/wardrobe");
  const frame = { paddingTop: insets.top + 28, paddingBottom: Math.max(insets.bottom, 28) };

  if (premium) {
    return (
      <View style={[styles.screen, frame]}>
        <View style={styles.top}>
          <Text style={pwText.label}>Limite de {month}</Text>
          <Text accessibilityRole="header" style={pwText.titleLg}>
            Você usou os {P.generationsPerMonth} looks deste mês
          </Text>
          <Text style={pwText.body}>Novos looks voltam em {renewal}. Suas roupas e os looks que você criou continuam aqui.</Text>
        </View>
        <Pressable testID="limit-back" accessibilityRole="button" onPress={back} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={pwText.button}>Voltar ao guarda-roupa</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.screen, frame]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", gap: 28 }} showsVerticalScrollIndicator={false}>
        <View>
          <View style={styles.top}>
            <Text style={pwText.label}>Limite de {month}</Text>
            <Text testID="limit-title" accessibilityRole="header" style={pwText.titleLg}>
              Seu próximo look está a um toque
            </Text>
            <Text style={pwText.body}>
              Você usou os {F.generationsPerMonth} looks grátis deste mês. Com o Premium você continua agora, de onde parou.
            </Text>
          </View>

          <View style={styles.compare}>
            <View
              accessible
              accessibilityLabel={`Grátis: ${F.generationsPerMonth} looks por mês`}
              style={[styles.plan, { backgroundColor: pw.white, borderWidth: 1, borderColor: pw.cardBorder }]}
            >
              <Text style={[pwText.itemStrong, { color: pw.muted }]}>Grátis</Text>
              <Text style={[pwText.number, { color: pw.muted }]}>{F.generationsPerMonth}</Text>
              <Text style={[pwText.item, { color: pw.muted }]}>looks por mês</Text>
            </View>
            <View
              accessible
              accessibilityLabel={`Premium: ${P.generationsPerMonth} looks por mês`}
              style={[styles.plan, { backgroundColor: pw.forest, borderWidth: 1, borderColor: pw.forest }]}
            >
              <Text style={[pwText.itemStrong, { color: pw.sand }]}>Premium</Text>
              <Text style={[pwText.number, { color: pw.ivory }]}>{P.generationsPerMonth}</Text>
              <Text style={[pwText.item, { color: pw.onForestSoft }]}>looks por mês</Text>
            </View>
          </View>

          <View style={{ marginTop: 20, gap: 12 }}>
            <Text style={[pwText.itemStrong, { fontSize: 14 }]}>Também no Premium</Text>
            {[`${P.previewsPerMonth} prévias no provador por mês`, `${P.wishAnalysesPerMonth} análises de compra por mês`].map((item) => (
              <View key={item} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <CheckIcon />
                <Text style={[pwText.item, { flex: 1 }]}>{item}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ gap: 12, alignItems: "center" }}>
          <Text style={[pwText.support, { textAlign: "center" }]}>
            Sem o Premium, novos looks voltam em {renewal}. Suas roupas e os looks que você criou continuam aqui.
          </Text>
          <Pressable
            testID="limit-upgrade"
            accessibilityRole="button"
            onPress={() => {
              track("paywall_cta_tap");
              router.push("/plans");
            }}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={pwText.button}>{trial ? `Continuar com ${trial}` : "Continuar com o Premium"}</Text>
          </Pressable>
          {perMonth && (
            <Text style={[pwText.support, { textAlign: "center" }]}>
              {trial ? "Depois, " : "A partir de "}
              {perMonth} por mês no plano anual. Cancele quando quiser.
            </Text>
          )}
          <Pressable
            testID="limit-back"
            accessibilityRole="button"
            onPress={() => {
              track("paywall_dismiss");
              back();
            }}
            style={styles.link}
          >
            <Text style={[pwText.item, { color: pw.muted, textDecorationLine: "underline" }]}>Voltar ao guarda-roupa</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: pw.ivory, paddingHorizontal: 24, justifyContent: "space-between" },
  top: { gap: 12 },
  compare: { flexDirection: "row", gap: 12, marginTop: 28 },
  plan: { flex: 1, borderRadius: pw.radiusCard, paddingVertical: 18, paddingHorizontal: 16, gap: 6 },
  button: { alignSelf: "stretch", minHeight: 56, borderRadius: pw.radiusButton, backgroundColor: pw.forest, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  pressed: { opacity: 0.85 },
  link: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
});
