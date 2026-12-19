import { router } from "expo-router";
import { Text } from "react-native";
import { PLAN_LIMITS } from "@vesto/domain";
import { useGenerationUsage } from "@/lib/api";
import { Button, Card, Row, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";
import { UpgradeHint } from "@/ui/upgrade";

// Tela 24 (Limite atingido). O limite é aplicado no backend, conforme o plano.

function renewalDate(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" });
}

export default function Limit() {
  const usage = useGenerationUsage();
  const limit = usage.data?.limit ?? PLAN_LIMITS.FREE.generationsPerMonth;
  return (
    <Screen footer={<Button label="Voltar ao guarda-roupa" onPress={() => router.replace("/wardrobe")} />}>
      <Text style={[typography.wordmark, { color: color.text.primary, fontSize: 44, marginTop: 32 }]}>
        {limit} de {limit}
      </Text>
      <Text style={[typography.headingSm, { color: color.text.primary }]}>Você usou todas as gerações deste mês</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Novas gerações ficam disponíveis em {renewalDate()}. Até lá, tudo o que você já criou continua aqui.
      </Text>
      <UpgradeHint>{`No Premium são ${PLAN_LIMITS.PREMIUM.generationsPerMonth} gerações de looks por mês, e você continua agora mesmo.`}</UpgradeHint>
      <Card>
        <Row label="Continua disponível" value="" />
        <Row last label="Consultar e editar suas roupas" value="✓" />
      </Card>
    </Screen>
  );
}
