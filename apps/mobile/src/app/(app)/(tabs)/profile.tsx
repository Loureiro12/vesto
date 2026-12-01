import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { LIMITS } from "@vesto/domain";
import { useGenerationUsage, useItems, useLooks, usePreviewUsage, useTryonProfile } from "@/lib/api";
import { Card, InfoBox, Row, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Tela 26 (Perfil), na parte que o beta já tem: uso, looks e foto do provador.
// DNA de estilo, objetivos, preferências e conta dependem do onboarding e do login.

export default function Profile() {
  const items = useItems();
  const looks = useLooks();
  const generations = useGenerationUsage();
  const previews = usePreviewUsage();
  const tryon = useTryonProfile();

  // Mesmo número do cabeçalho do guarda-roupa: só peças já confirmadas.
  const itemCount = items.data?.filter((i) => i.status === "READY").length ?? 0;
  const lookCount = looks.data?.length ?? 0;
  const hasPhoto = Boolean(tryon.data?.photo_path);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={[typography.headingMd, { color: color.text.primary }]}>V</Text>
        </View>
        <View>
          <Text style={[typography.headingMd, { color: color.text.primary }]}>Seu perfil</Text>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Conta de teste · Beta</Text>
        </View>
      </View>

      <Card style={{ paddingVertical: 16, gap: 14 }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>Uso no beta</Text>
        <Usage label="Peças" used={itemCount} limit={LIMITS.items} />
        <Usage label="Gerações neste mês" used={generations.data?.used ?? 0} limit={LIMITS.generationsPerMonth} />
        <Usage label="Prévias neste mês" used={previews.data?.used ?? 0} limit={LIMITS.previewsPerMonth} />
      </Card>

      <Card>
        <Row
          testID="profile-tryon"
          label="Foto do provador"
          value={hasPhoto ? "Enviada" : "Adicionar"}
          onPress={() => router.push(hasPhoto ? "/tryon/manage" : "/tryon/photo")}
        />
        <Row
          last
          testID="profile-looks"
          label="Meus looks"
          value={`${lookCount} ${lookCount === 1 ? "salvo" : "salvos"}`}
          onPress={() => router.push("/looks")}
        />
      </Card>

      <InfoBox>
        Nesta versão de teste não há login: seus dados ficam ligados a esta instalação. Se você apagar o app, perde o guarda-roupa e os looks.
      </InfoBox>
    </Screen>
  );
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <View style={{ gap: 6 }} accessibilityLabel={`${label}: ${used} de ${limit}`}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={[typography.bodyMd, { color: color.text.primary }]}>{label}</Text>
        <Text style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>
          {used} de {limit}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.min(100, (used / limit) * 100)}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: color.brand.accent, alignItems: "center", justifyContent: "center" },
  track: { height: 8, borderRadius: 4, backgroundColor: color.surface.track, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: color.brand.primary },
});
