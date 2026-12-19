import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ALIGNED_FROM, CATEGORY_LABELS, GAP_BAND_LABELS, PRACTICE_DAYS, STYLE_LABELS, type EvolutionAction } from "@vesto/domain";
import { useEvolutionPlan, useStyleGap } from "@/lib/wardrobe";
import { ProgressBar, ScoreRing, Tag } from "@/ui/forms";
import { Button, Card, Screen } from "@/ui/kit";
import { TourCard } from "@/ui/tour";
import { color, radius, typography } from "@/ui/theme";

// Tela 25 (Style Gap). A cobertura fica separada do alinhamento para não
// confundir afinidade de estilo com capacidade de montar looks.
//
// A meta é a faixa "Alinhado", não 100%: pela conta do alinhamento, 100 só
// existe se todas as peças forem perfeitas para o estilo. "Como evoluir" lista
// o que a pessoa pode fazer, com o ganho de cada ação em pontos.

const COVERAGE_TITLES = { TOP: "Parte de cima", BOTTOM: "Parte de baixo", FOOTWEAR: "Calçados", OUTERWEAR: "Casacos" } as const;
const MISSING_TITLES = { TOP: "Uma parte de cima", BOTTOM: "Uma parte de baixo", FOOTWEAR: "Um calçado", OUTERWEAR: "Um casaco" } as const;

const points = (n: number) => `${n} ${n === 1 ? "ponto" : "pontos"}`;

function ActionCard({ testID, overline, title, body, badge, children }: { testID: string; overline: string; title: string; body: string; badge: string; children: ReactNode }) {
  return (
    <Card style={styles.action}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[typography.overline, { color: color.text.secondary }]}>{overline}</Text>
          <Text testID={testID} style={[typography.titleSection, { color: color.text.primary }]}>
            {title}
          </Text>
        </View>
        <Tag tone="dark" label={badge} />
      </View>
      <Text style={[typography.bodyMd, { color: color.text.secondary }]}>{body}</Text>
      {children}
    </Card>
  );
}

function Action({ action, target }: { action: EvolutionAction; target: string }) {
  switch (action.kind) {
    case "WEAR_ITEM":
      return (
        <ActionCard
          testID="evolve-wear"
          overline="Use o que já tem"
          title={action.name}
          body="É a sua peça mais alinhada que ainda não entrou em um look usado."
          badge="Na prática"
        >
          <Button variant="secondary" label="Criar look com esta peça" onPress={() => router.push({ pathname: "/create-look", params: { requiredItemId: action.itemId } })} />
        </ActionCard>
      );
    case "BUY_WISH":
      return (
        <ActionCard
          testID="evolve-wish"
          overline="Da sua lista de desejos"
          title={action.name}
          body={`Com esta peça, seu guarda-roupa vai a ${points(action.result)}.`}
          badge={`+${points(action.gain)}`}
        >
          <Button variant="secondary" label="Ver o desejo" onPress={() => router.push({ pathname: "/wishlist/[id]", params: { id: action.wishId } })} />
        </ActionCard>
      );
    case "MISSING_PIECE":
      return (
        <ActionCard
          testID="evolve-missing"
          overline="Peça que falta"
          title={`${MISSING_TITLES[action.category]} ${target}`}
          body={`É onde uma peça nova rende mais. Uma bem alinhada leva você a ${points(action.result)}. Adicione à lista de desejos para avaliar antes de comprar.`}
          badge={`+${points(action.gain)}`}
        >
          <Button variant="secondary" label="Adicionar à lista de desejos" onPress={() => router.push("/wishlist/new")} />
        </ActionCard>
      );
    case "ARCHIVE_ITEMS": {
      const count = action.items.length;
      return (
        <ActionCard
          testID="evolve-archive"
          overline="Peças que afastam"
          title={count === 1 ? "1 peça puxa para baixo" : `${count} peças puxam para baixo`}
          body={`${count === 1 ? "Ela combina" : "Elas combinam"} pouco com o ${target}. Arquivar leva você a ${points(action.result)}, sem faltar peça para montar looks.`}
          badge={`+${points(action.gain)}`}
        >
          <View>
            {action.items.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Ver ${item.name}`}
                onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
                style={({ pressed }) => [styles.itemRow, pressed && { opacity: 0.7 }]}
              >
                <Text style={[typography.bodyMd, { color: color.text.primary, flex: 1 }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.titleSection.fontFamily }]}>Ver ›</Text>
              </Pressable>
            ))}
          </View>
        </ActionCard>
      );
    }
  }
}

export default function Evolution() {
  const gap = useStyleGap();
  const plan = useEvolutionPlan();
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
          <View style={{ flex: 1, gap: 18 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
              <ScoreRing value={gap.alignment} unit="pontos" />
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>Alinhamento</Text>
                <Text testID="gap-summary" style={[typography.titleSection, { color: color.text.onPrimary }]}>
                  {gap.alignment >= ALIGNED_FROM
                    ? `Seu guarda-roupa está alinhado ao seu ${target}`
                    : `Faltam ${points(ALIGNED_FROM - gap.alignment)} para ficar alinhado ao seu ${target}`}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {gap.band && <Tag tone="light" label={GAP_BAND_LABELS[gap.band]} />}
                  {gap.preliminary && <Tag tone="warning" label="Diagnóstico preliminar" />}
                </View>
              </View>
            </View>
            <View style={{ gap: 6 }} accessibilityLabel={`${points(gap.alignment)} de 100. A faixa Alinhado começa em ${ALIGNED_FROM}.`}>
              <View style={styles.scale}>
                <View style={[styles.scaleFill, { width: `${gap.alignment}%` }]} />
                <View style={[styles.scaleMark, { left: `${ALIGNED_FROM}%` }]} />
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={[typography.tag, { color: color.text.onPrimaryMuted }]}>0</Text>
                <Text style={[typography.tag, { color: color.text.onPrimary }]}>Alinhado a partir de {ALIGNED_FROM}</Text>
                <Text style={[typography.tag, { color: color.text.onPrimaryMuted }]}>100</Text>
              </View>
            </View>
          </View>
        )}
      </View>

      {gap.alignment !== null && (
        <Card style={{ paddingVertical: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={[typography.titleSection, { color: color.text.primary }]}>Na prática</Text>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>Últimos {PRACTICE_DAYS} dias</Text>
          </View>
          {plan.practice === null ? (
            <Text testID="practice-empty" style={[typography.bodyMd, { color: color.text.secondary }]}>
              Marque “Vou usar este” nos looks que você vestir. Aqui aparece o quanto o que você usa de verdade está alinhado ao seu {target}.
            </Text>
          ) : (
            <>
              {[
                { label: "Seu guarda-roupa", value: gap.alignment },
                { label: plan.practiceLooks === 1 ? "O look que você usou" : `Os ${plan.practiceLooks} looks que você usou`, value: plan.practice },
              ].map((entry) => (
                <View key={entry.label} style={{ gap: 6 }} accessibilityLabel={`${entry.label}: ${points(entry.value)}`}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={[typography.bodyMd, { color: color.text.primary }]}>{entry.label}</Text>
                    <Text style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>{entry.value}</Text>
                  </View>
                  <ProgressBar value={entry.value / 100} />
                </View>
              ))}
              <Text testID="practice-summary" style={[typography.bodyMd, { color: color.text.secondary }]}>
                {plan.practice > gap.alignment
                  ? "Você está se vestindo melhor do que o guarda-roupa sugere. Cada look alinhado que você usa sobe este número."
                  : plan.practice < gap.alignment
                    ? "Seu guarda-roupa tem peças mais alinhadas do que as que você tem usado. Dê preferência a elas nos próximos looks."
                    : "O que você usa acompanha o seu guarda-roupa. Looks com as peças mais alinhadas sobem este número."}
              </Text>
            </>
          )}
        </Card>
      )}

      {target && plan.actions.length > 0 && (
        <>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={[typography.titleSection, { color: color.text.primary }]}>Como evoluir</Text>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>
              {plan.actions.length} {plan.actions.length === 1 ? "ação" : "ações"}
            </Text>
          </View>
          {plan.actions.map((action) => (
            <Action key={action.kind} action={action} target={target} />
          ))}
        </>
      )}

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
  scale: { height: 8, borderRadius: 4, backgroundColor: color.brand.primaryMid },
  scaleFill: { position: "absolute", left: 0, top: 0, height: 8, borderRadius: 4, backgroundColor: color.background.primary },
  scaleMark: { position: "absolute", top: -3, width: 2, height: 14, marginLeft: -1, backgroundColor: color.text.onPrimary },
  action: { paddingVertical: 16, gap: 12 },
  itemRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border.default },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "48%", flexGrow: 1, backgroundColor: color.background.surface, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, padding: 14, gap: 4 },
});
