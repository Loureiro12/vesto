import { router } from "expo-router";
import { Text, View } from "react-native";
import { usePlanUsage } from "@/lib/api";
import { Button } from "./kit";
import { color, radius, typography } from "./theme";

/**
 * Convite para o Premium no ponto em que um limite do plano Grátis acabou.
 * Leva à tela de planos ou ao painel que a tela indicar em `onOpen`.
 */
export function UpgradeHint({ children, onOpen, testID = "upgrade-hint" }: { children: string; onOpen?: () => void; testID?: string }) {
  const plan = usePlanUsage().data?.plan;
  if (plan !== "FREE") return null;
  return (
    <View testID={testID} style={{ backgroundColor: color.background.surface, borderRadius: radius.card, padding: 16, gap: 12 }}>
      <Text style={[typography.bodyMd, { color: color.text.primary }]}>{children}</Text>
      <Button
        testID={`${testID}-open`}
        variant="secondary"
        label="Conhecer o Premium"
        onPress={onOpen ?? (() => router.push("/plans"))}
      />
    </View>
  );
}
