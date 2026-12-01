import { router } from "expo-router";
import { Text } from "react-native";
import { LIMITS } from "@vesto/domain";
import { Button, Card, Row, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Tela 24 (Limite atingido). O limite é aplicado no backend.

function renewalDate(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" });
}

export default function Limit() {
  return (
    <Screen footer={<Button label="Voltar ao guarda-roupa" onPress={() => router.replace("/wardrobe")} />}>
      <Text style={[typography.wordmark, { color: color.text.primary, fontSize: 44, marginTop: 32 }]}>
        {LIMITS.generationsPerMonth} de {LIMITS.generationsPerMonth}
      </Text>
      <Text style={[typography.headingSm, { color: color.text.primary }]}>Você usou todas as gerações deste mês</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Novas gerações ficam disponíveis em {renewalDate()}. Até lá, tudo o que você já criou continua aqui.
      </Text>
      <Card>
        <Row label="Continua disponível" value="" />
        <Row last label="Consultar e editar suas roupas" value="✓" />
      </Card>
    </Screen>
  );
}
