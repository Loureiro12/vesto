import { router } from "expo-router";
import { Text, View } from "react-native";
import { usePlanUsage } from "@/lib/api";
import { Button } from "./kit";
import { color, radius, typography } from "./theme";

/**
 * Convite para o Premium no ponto em que um limite do plano acabou. No plano
 * Grátis leva à tela de planos; no Premium só aparece quando há `credits`
 * (limite do provador, que se resolve com créditos).
 */
export function UpgradeHint({ children, credits, testID = "upgrade-hint" }: { children: string; credits?: boolean; testID?: string }) {
  const plan = usePlanUsage().data?.plan;
  if (!plan || (plan === "PREMIUM" && !credits)) return null;
  return (
    <View testID={testID} style={{ backgroundColor: color.background.surface, borderRadius: radius.card, padding: 16, gap: 12 }}>
      <Text style={[typography.bodyMd, { color: color.text.primary }]}>{children}</Text>
      <Button
        testID={`${testID}-open`}
        variant="secondary"
        label={plan === "PREMIUM" ? "Comprar créditos" : "Conhecer o Premium"}
        onPress={() => router.push("/plans")}
      />
    </View>
  );
}
