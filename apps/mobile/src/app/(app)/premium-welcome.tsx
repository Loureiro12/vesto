import { router, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PLAN_LIMITS, greetingName } from "@vesto/domain";
import { useSession } from "@/lib/session";
import { DiamondIcon } from "@/ui/premium";
import { color, radius, size, typography } from "@/ui/theme";
import { Private } from "@/ui/private";

// Boas-vindas ao Premium, logo depois da assinatura: o que foi liberado e o
// primeiro passo. Vindo da tela de planos, ela fica embaixo e "Ver meu plano" só
// volta; vindo de outro lugar (`from`: oferta do primeiro acesso ou painel de limites), a
// tela de planos é aberta.

const P = PLAN_LIMITS.PREMIUM;
const UNLOCKED: { title: string; detail: string }[] = [
  { title: `${P.generationsPerMonth} looks por mês`, detail: "Monte looks todos os dias, com folga." },
  { title: "Guarda-roupa sem limite", detail: "Cadastre todas as suas peças." },
  { title: `${P.previewsPerMonth} prévias no provador por mês`, detail: "Veja o look no corpo antes de se vestir." },
  { title: "Mais análises de compra e do guarda-roupa", detail: "Saiba o que falta e o que vale comprar." },
];

export default function PremiumWelcome() {
  const insets = useSafeAreaInsets();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const name = greetingName(useSession().profile?.first_name);
  return (
    <View style={{ flex: 1, backgroundColor: color.dark.background, paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 24) }}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.badge}>
          <DiamondIcon size={34} />
        </View>
        <View style={{ gap: 10 }}>
          <Text style={[typography.overline, { color: color.brand.accent }]}>Vestory Premium</Text>
          <Private>
            <Text testID="premium-welcome-title" accessibilityRole="header" style={styles.title}>
              {name ? `Bem-vindo ao Premium, ${name}` : "Bem-vindo ao Premium"}
            </Text>
          </Private>
          <Text style={[typography.bodyLg, { color: color.dark.textMuted }]}>Tudo já está liberado na sua conta.</Text>
        </View>
        <View style={styles.list}>
          {UNLOCKED.map((item) => (
            <View key={item.title} style={{ flexDirection: "row", gap: 12 }}>
              <Text style={{ color: color.brand.accent, fontSize: 15, lineHeight: 22 }}>✓</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[typography.bodyLg, { color: color.text.onPrimary, fontFamily: typography.titleSection.fontFamily }]}>{item.title}</Text>
                <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>{item.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 24, paddingTop: 12, gap: 4 }}>
        <Pressable
          testID="premium-welcome-create"
          accessibilityRole="button"
          onPress={() => router.replace("/create-look")}
          style={({ pressed }) => [styles.primary, pressed && { opacity: 0.88 }]}
        >
          <Text style={[typography.button, { color: color.text.primary }]}>Criar um look agora</Text>
        </Pressable>
        <Pressable testID="premium-welcome-plan" accessibilityRole="button" onPress={() => (from ? router.replace("/plans") : router.back())} style={styles.secondary}>
          <Text style={[typography.button, { color: color.brand.accent }]}>Ver meu plano</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingBottom: 24, gap: 24 },
  badge: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(214,200,178,0.16)", alignItems: "center", justifyContent: "center" },
  title: { fontFamily: typography.headingXl.fontFamily, fontSize: 34, lineHeight: 38, letterSpacing: -0.8, color: color.text.onPrimary },
  list: { backgroundColor: "rgba(214,200,178,0.1)", borderRadius: radius.card, padding: 18, gap: 14 },
  primary: { minHeight: size.buttonPrimary, borderRadius: radius.control, backgroundColor: color.brand.accent, alignItems: "center", justifyContent: "center" },
  secondary: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
