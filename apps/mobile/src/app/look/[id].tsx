import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import {
  CATEGORY_LABELS,
  CLIMATE_LABELS,
  OCCASION_LABELS,
  OUTFIT_TYPES,
  OUTFIT_TYPE_LABELS,
  PERIOD_LABELS,
  type OutfitType,
} from "@vesto/domain";
import { useGeneration, useItems, useSetAvailability, useSignedUrls, useUpdateLook, type SavedGeneration } from "@/lib/api";
import { Button, Card, Centered, InfoBox, Photo, Row, Screen, Segmented } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Telas 20 (Look) e 23 (Look sem peças). O conteúdo vem do que a função
// gravou no banco, então a tela também abre um look antigo.

export default function Look() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const generation = useGeneration(id);

  if (generation.isPending) {
    return (
      <Screen leading="back" onLeading={() => router.replace("/")}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (generation.isError) {
    return (
      <Screen leading="back" onLeading={() => router.replace("/")} scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>Não foi possível abrir este look.</Text>
          <Button label="Tentar de novo" onPress={() => generation.refetch()} style={{ alignSelf: "stretch" }} />
        </Centered>
      </Screen>
    );
  }
  const data = generation.data;
  const { request } = data;
  const context = `${OCCASION_LABELS[request.occasion]} · ${PERIOD_LABELS[request.period]} · ${CLIMATE_LABELS[request.climate]}`;
  return data.looks.length === 0 ? <Missing data={data} context={context} /> : <Outfits data={data} context={context} />;
}

function Outfits({ data, context }: { data: SavedGeneration; context: string }) {
  const looks = OUTFIT_TYPES.flatMap((type) => data.looks.filter((l) => l.type === type));
  const [selected, setSelected] = useState<OutfitType>(looks[0]!.type);
  const look = looks.find((l) => l.type === selected) ?? looks[0]!;
  const items = useItems();
  const update = useUpdateLook(data.id);

  const pieces = [...look.look_items]
    .sort((a, b) => a.position - b.position)
    .map((li) => ({ ...li, item: items.data?.find((i) => i.id === li.item_id) }));
  const urls = useSignedUrls(pieces.map((p) => p.item?.original_path));
  const [hero, ...rest] = pieces;

  const tile = (piece: (typeof pieces)[number], big: boolean) => (
    <View key={piece.item_id} testID={`look-item-${piece.slot}`} style={[styles.piece, big && { flex: 1 }]}>
      <Photo
        uri={piece.item?.original_path ? urls[piece.item.original_path] : undefined}
        label={piece.item?.name ?? undefined}
        fit="contain"
        style={big ? styles.heroPhoto : styles.smallPhoto}
      />
      <Text numberOfLines={2} style={[typography.bodySm, { color: color.text.primary, textAlign: "center", fontFamily: typography.tag.fontFamily }]}>
        {piece.item?.name ?? "Peça removida"}
      </Text>
    </View>
  );

  return (
    <Screen
      centeredTitle
      title={context}
      leading="back"
      onLeading={() => router.replace("/")}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable
            testID="favorite"
            accessibilityRole="button"
            accessibilityLabel={look.favorited ? "Remover dos favoritos" : "Favoritar"}
            accessibilityState={{ selected: look.favorited }}
            onPress={() => update.mutate({ id: look.id, patch: { favorited: !look.favorited } })}
            style={styles.iconButton}
          >
            <Text style={{ fontSize: 24, color: look.favorited ? color.feedback.error : color.text.primary }}>{look.favorited ? "♥" : "♡"}</Text>
          </Pressable>
          <Button
            testID="wear-look"
            label={look.worn_at ? "Marcado como usado" : "Vou usar este"}
            disabled={Boolean(look.worn_at)}
            loading={update.isPending}
            style={{ flex: 1 }}
            onPress={() => update.mutate({ id: look.id, patch: { worn_at: new Date().toISOString() } }, { onSuccess: () => router.replace("/") })}
          />
        </View>
      }
    >
      {looks.length > 1 && (
        <Segmented
          testID="alternative"
          value={look.type}
          onChange={setSelected}
          options={looks.map((l) => ({ value: l.type, label: OUTFIT_TYPE_LABELS[l.type] }))}
        />
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {hero && tile(hero, true)}
        <View style={{ flex: 1, gap: 10 }}>{rest.map((piece) => tile(piece, false))}</View>
      </View>
      <View style={{ gap: 6 }}>
        <Text testID="look-name" style={[typography.headingSm, { color: color.text.primary }]}>
          {look.name}
        </Text>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>Salvo em Looks</Text>
      </View>
      <Text testID="look-explanation" style={[typography.bodyLg, { color: color.text.tertiary }]}>
        {look.explanation}
      </Text>
      {look.styling_tips.map((tip) => (
        <InfoBox key={tip}>✦ {tip}</InfoBox>
      ))}
      {data.limitations.map((limitation) => (
        <InfoBox key={limitation} tone="warning">
          {limitation}
        </InfoBox>
      ))}
    </Screen>
  );
}

function Missing({ data, context }: { data: SavedGeneration; context: string }) {
  const items = useItems();
  const setAvailability = useSetAvailability();
  const missing = data.missing_categories;
  // Peças que resolveriam a falta só de serem marcadas como disponíveis.
  const fixable = (items.data ?? []).filter(
    (i) => i.status === "READY" && i.availability !== "AVAILABLE" && missing.some((m) => m.category === i.category && m.reason === "UNAVAILABLE"),
  );
  const failed = data.status === "FAILED";

  return (
    <Screen
      centeredTitle
      title={context}
      leading="back"
      onLeading={() => router.replace("/")}
      footer={
        <>
          {fixable.slice(0, 1).map((item) => (
            <Button
              key={item.id}
              testID="mark-available"
              label={`Marcar ${item.name?.toLowerCase()} como disponível`}
              loading={setAvailability.isPending}
              onPress={() => setAvailability.mutate({ id: item.id, availability: "AVAILABLE" }, { onSuccess: () => router.replace("/create-look") })}
            />
          ))}
          <Button variant={fixable.length ? "secondary" : "primary"} label="Cadastrar outra peça" onPress={() => router.replace("/capture")} />
          <Button variant="text" testID="change-occasion" label="Mudar a ocasião" onPress={() => router.replace("/create-look")} />
        </>
      }
    >
      <Text testID="missing-title" style={[typography.headingXl, { color: color.text.primary, marginTop: 16 }]}>
        {failed ? "Não conseguimos montar o look" : "Ainda não dá para montar este look"}
      </Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        {failed
          ? "Algo deu errado na geração. Esta tentativa não consumiu o seu limite."
          : "Não vamos inventar roupas. Falta pelo menos uma peça entre as que estão disponíveis."}
      </Text>
      {!failed && (
        <Card>
          {data.slot_options.map((slot) => (
            <Row
              key={slot.category}
              label={CATEGORY_LABELS[slot.category]}
              danger={slot.options === 0}
              value={slot.options === 0 ? "Nenhum disponível" : `${slot.options} ${slot.options === 1 ? "opção" : "opções"}`}
            />
          ))}
          <View style={{ paddingVertical: 14, gap: 4 }}>
            {missing.map((m) => (
              <Text key={m.category} style={[typography.bodySm, { color: color.text.secondary }]}>
                {m.message}
              </Text>
            ))}
          </View>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  piece: { backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, padding: 10, gap: 8 },
  heroPhoto: { flex: 1, minHeight: 200, borderRadius: 12 },
  smallPhoto: { height: 96, borderRadius: 12 },
  iconButton: { width: 56, height: 56, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
