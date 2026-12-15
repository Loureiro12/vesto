import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { CATEGORY_LABELS, GAP_BAND_LABELS, STYLE_LABELS } from "@vesto/domain";
import { useStyleGap } from "@/lib/wardrobe";
import { ProgressBar, ScoreRing, Tag } from "@/ui/forms";
import { Button, Card, Screen } from "@/ui/kit";
import { TourCard } from "@/ui/tour";
import { color, radius, typography } from "@/ui/theme";

// Tela 25 (Style Gap). A cobertura fica separada do alinhamento para não
// confundir afinidade de estilo com capacidade de montar looks.

const COVERAGE_TITLES = { TOP: "Parte de cima", BOTTOM: "Parte de baixo", FOOTWEAR: "Calçados", OUTERWEAR: "Casacos" } as const;

export default function Evolution() {
  const gap = useStyleGap();
  const target = gap.targetStyle ? STYLE_LABELS[gap.targetStyle].toLowerCase() : null;

  return (
    <Screen
      title="Evolução"
      footer={
        <Button
          variant="secondary"
          testID="gap-create-look"
          label="Criar look no modo transição"
          onPress={() => router.push({ pathname: "/create-look", params: { mode: "TRANSITION" } })}
        />
      }
    >
      <TourCard tab="evolution" />
      <View style={styles.hero}>
        {gap.alignment === null ? (
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>Alinhamento</Text>
            <Text testID="gap-empty" style={[typography.titleSection, { color: color.text.onPrimary }]}>
              {gap.itemCount === 0 ? "Cadastre peças para ver o seu alinhamento" : "Refaça o teste de estilo para definir aonde você quer chegar"}
            </Text>
          </View>
        ) : (
          <>
            <ScoreRing value={gap.alignment} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>Alinhamento</Text>
              <Text testID="gap-summary" style={[typography.titleSection, { color: color.text.onPrimary }]}>
                {gap.alignment >= 100 ? `Seu guarda-roupa já é ${target}` : `Faltam ${100 - gap.alignment}% para o seu ${target}`}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {gap.band && <Tag tone="light" label={GAP_BAND_LABELS[gap.band]} />}
                {gap.preliminary && <Tag tone="warning" label="Diagnóstico preliminar" />}
              </View>
            </View>
          </>
        )}
      </View>

      {gap.inventory.length > 0 && (
        <Card style={{ paddingVertical: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={[typography.titleSection, { color: color.text.primary }]}>Seu guarda-roupa hoje</Text>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>
              {gap.itemCount} {gap.itemCount === 1 ? "peça" : "peças"}
            </Text>
          </View>
          {gap.inventory.map((entry) => (
            <View key={entry.style} style={{ gap: 6 }} accessibilityLabel={`${STYLE_LABELS[entry.style]}: ${entry.share}%`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={[typography.bodyMd, { color: color.text.primary }]}>{STYLE_LABELS[entry.style]}</Text>
                <Text style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>{entry.share}%</Text>
              </View>
              <ProgressBar value={entry.share / 100} />
            </View>
          ))}
        </Card>
      )}

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>Cobertura por categoria</Text>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>Para montar looks</Text>
      </View>
      <View style={styles.grid}>
        {gap.coverage.map((entry) => (
          <View key={entry.category} style={styles.cell} accessibilityLabel={`${CATEGORY_LABELS[entry.category]}: ${entry.count} peças disponíveis, cobertura ${entry.good ? "boa" : "limitada"}`}>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>{COVERAGE_TITLES[entry.category]}</Text>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 18 }]}>
                {entry.count} {entry.count === 1 ? "peça" : "peças"}
              </Text>
              <Text style={[typography.tag, { color: entry.good ? color.text.primary : color.feedback.warningInline }]}>
                {entry.good ? "Boa" : "Limitada"}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.brand.primary, borderRadius: radius.cardLg, padding: 20, flexDirection: "row", alignItems: "center", gap: 18, minHeight: 150 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "48%", flexGrow: 1, backgroundColor: color.background.surface, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, padding: 14, gap: 4 },
});
