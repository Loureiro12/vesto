import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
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
import {
  ApiError,
  isStale,
  useGenerateTryon,
  useGeneration,
  useItems,
  useLatestPreview,
  usePreviewUsage,
  useSetAvailability,
  useSignedUrls,
  useTryonProfile,
  useUpdateLook,
  type SavedGeneration,
  type SavedLook,
} from "@/lib/api";
import { Button, Card, Centered, InfoBox, Photo, Row, Screen, Segmented } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Telas 20 (Look), 31 (Look em você) e 23 (Look sem peças). O conteúdo vem do que a função
// gravou no banco, então a tela também abre um look antigo.

export default function Look() {
  const { id, look, view, autogen } = useLocalSearchParams<{ id: string; look?: string; view?: string; autogen?: string }>();
  const generation = useGeneration(id);

  if (generation.isPending) {
    return (
      <Screen leading="back" onLeading={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (generation.isError) {
    return (
      <Screen leading="back" onLeading={() => (router.canGoBack() ? router.back() : router.replace("/"))} scroll={false}>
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
  return data.looks.length === 0 ? <Missing data={data} context={context} /> : <Outfits data={data} context={context} initialLook={look} initialView={view === "tryon" ? "tryon" : "pieces"} autogen={autogen === "1"} />;
}

type LookView = "pieces" | "tryon";

function Outfits({
  data,
  context,
  initialLook,
  initialView,
  autogen,
}: {
  data: SavedGeneration;
  context: string;
  initialLook?: string;
  initialView: LookView;
  autogen: boolean;
}) {
  const looks = OUTFIT_TYPES.flatMap((type) => data.looks.filter((l) => l.type === type));
  const [selected, setSelected] = useState<OutfitType>((looks.find((l) => l.id === initialLook) ?? looks[0]!).type);
  const [view, setView] = useState<LookView>(initialView);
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
      onLeading={() => (router.canGoBack() ? router.back() : router.replace("/"))}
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
      <Segmented
        testID="look-view"
        value={view}
        onChange={setView}
        options={[
          { value: "pieces", label: "Peças" },
          { value: "tryon", label: "Em você" },
        ]}
      />
      {looks.length > 1 && (
        <Segmented
          testID="alternative"
          value={look.type}
          onChange={setSelected}
          options={looks.map((l) => ({ value: l.type, label: OUTFIT_TYPE_LABELS[l.type] }))}
        />
      )}
      {view === "tryon" ? (
        <TryOn key={look.id} look={look} generationId={data.id} autogen={autogen && look.id === initialLook} />
      ) : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {hero && tile(hero, true)}
          <View style={{ flex: 1, gap: 10 }}>{rest.map((piece) => tile(piece, false))}</View>
        </View>
      )}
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

/** "Em você": a prévia mais recente do look, ou o caminho para gerar uma. */
function TryOn({ look, generationId, autogen }: { look: SavedLook; generationId: string; autogen: boolean }) {
  const profile = useTryonProfile();
  const generate = useGenerateTryon(look.id);
  const preview = useLatestPreview(look.id, generate.isPending);
  const usage = usePreviewUsage();
  const latest = preview.data;
  const urls = useSignedUrls([latest?.image_path]);
  const hasPhoto = Boolean(profile.data?.photo_path);

  // Depois de enviar a foto a partir deste look, a primeira prévia sai sozinha.
  const started = useRef(false);
  useEffect(() => {
    if (!autogen || started.current || !hasPhoto || preview.isPending || latest) return;
    started.current = true;
    generate.mutate();
  }, [autogen, hasPhoto, preview.isPending, latest, generate]);

  if (profile.isPending || preview.isPending) {
    return (
      <View style={styles.tryonBox}>
        <ActivityIndicator color={color.brand.primary} />
      </View>
    );
  }

  if (!hasPhoto) {
    return (
      <View style={[styles.tryonBox, { padding: 20, gap: 12 }]}>
        <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Veja este look em você</Text>
        <Text style={[typography.bodyMd, { color: color.text.secondary, textAlign: "center" }]}>
          Envie uma foto de corpo inteiro e mostramos uma prévia antes de você vestir.
        </Text>
        <Button
          testID="tryon-start"
          label="Enviar minha foto"
          style={{ alignSelf: "stretch" }}
          onPress={() => router.push({ pathname: "/tryon/photo", params: { lookId: look.id, generationId } })}
        />
      </View>
    );
  }

  const working = generate.isPending || (latest?.status === "PROCESSING" && !isStale(latest));
  const remaining = usage.data ? Math.max(0, usage.data.limit - usage.data.used) : null;
  const limitReached = generate.error instanceof ApiError && generate.error.code === "PREVIEW_LIMIT_REACHED";
  const failure = working
    ? null
    : generate.isError
      ? generate.error.message
      : latest?.status === "FAILED"
        ? latest.failure_reason
        : latest && isStale(latest)
          ? "A prévia demorou demais para ficar pronta."
          : null;
  const ready = !working && latest?.status === "READY" && latest.image_path ? latest : null;

  return (
    <View style={{ gap: 12 }}>
      {working ? (
        <View testID="tryon-working" style={[styles.tryonBox, { padding: 20, gap: 12 }]}>
          <ActivityIndicator size="large" color={color.brand.primary} />
          <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Montando a sua prévia</Text>
          <Text style={[typography.bodyMd, { color: color.text.secondary, textAlign: "center" }]}>
            Pode levar um pouco. Você pode sair desta tela: ela fica salva junto do look.
          </Text>
        </View>
      ) : ready ? (
        <View>
          <Photo fit="contain" uri={urls[ready.image_path!]} label={`Prévia de ${look.name} em você`} style={styles.tryonImage} />
          <View style={styles.aiBadge}>
            <Text testID="tryon-badge" style={[typography.tag, { color: color.dark.text }]}>Prévia gerada por IA</Text>
          </View>
        </View>
      ) : (
        <View style={[styles.tryonBox, { padding: 20, gap: 12 }]}>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>
            {failure ?? "Ainda não há prévia deste look."}
          </Text>
        </View>
      )}
      {failure && ready === null && !limitReached && <InfoBox tone="error">Esta tentativa não consumiu o seu limite.</InfoBox>}
      {!working && (
        <Button
          testID="tryon-generate"
          variant={ready ? "secondary" : "primary"}
          label={ready ? "Gerar de novo" : failure ? "Tentar de novo" : "Gerar prévia"}
          disabled={remaining === 0}
          onPress={() => generate.mutate()}
        />
      )}
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        Simulação aproximada: mostra cores e proporções, mas não garante tamanho nem caimento.
        {remaining !== null ? ` Prévias disponíveis neste mês: ${remaining}.` : ""}
      </Text>
    </View>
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
      onLeading={() => (router.canGoBack() ? router.back() : router.replace("/"))}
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
  tryonBox: { minHeight: 300, borderRadius: radius.cardLg, backgroundColor: color.surface.placeholder, alignItems: "center", justifyContent: "center" },
  tryonImage: { height: 396, borderRadius: radius.cardLg },
  aiBadge: { position: "absolute", top: 12, left: 12, backgroundColor: color.dark.background, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  iconButton: { width: 56, height: 56, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
