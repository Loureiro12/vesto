import { Stack, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import {
  CATEGORY_LABELS,
  STYLE_LABELS,
  catalogByStyle,
  catalogItemId,
  catalogPiece,
  cutoutOf,
  isExample,
  periodFromHour,
  shortPiece,
  slotsWithoutPieces,
  thumbnailOf,
  type Occasion,
  type RequiredSlot,
  type Slot,
  type WardrobeItemRow,
} from "@vesto/domain";
import { isNetworkError, useFirstLook, useItems, useSignedUrls, useUpdateLook } from "@/lib/api";
import { track } from "@/lib/analytics";
import { CATALOG_IMAGES } from "@/lib/catalog-images";
import { useSession } from "@/lib/session";
import { useWeather } from "@/lib/weather";
import { CheckMark } from "@/ui/first-steps";
import { Button, Centered, InfoBox, Photo, Screen } from "@/ui/kit";
import { LookLoading } from "@/ui/look-loading";
import { Board, Tile } from "@/ui/missing-look";
import { ReportContent } from "@/ui/report";
import { SuggestedPhoto } from "@/ui/suggested-piece";
import { color, radius, typography } from "@/ui/theme";

// Primeiro look. Quem acabou de criar a conta marca, em três telas, as peças
// que já tem (packages/domain/src/first-look.ts) e recebe um look de verdade,
// sem fotografar nada. As peças entram com a foto de exemplo, que a pessoa
// troca depois. A categoria que já tem peça no guarda-roupa é pulada.

const TITLE: Record<RequiredSlot, string> = { TOP: "Quais destas você tem?", BOTTOM: "E na parte de baixo?", FOOTWEAR: "E nos pés?" };

const FOR: Record<Occasion, string> = {
  EVERYDAY: "Para o dia a dia",
  WORK: "Para o trabalho",
  MEETING: "Para uma reunião",
  DATE: "Para um encontro",
  RESTAURANT: "Para sair para comer",
  PARTY: "Para uma festa",
  WEDDING: "Para um casamento",
  TRAVEL: "Para uma viagem",
  OTHER: "Para a sua ocasião",
};

const isUsable = (row: WardrobeItemRow) => row.status === "READY" && row.availability === "AVAILABLE";
const leave = () => router.dismissTo("/");

export default function FirstLook() {
  const items = useItems();
  if (!items.data) {
    return (
      <Screen leading="close" onLeading={leave} scroll={false}>
        <Centered>
          {items.isError ? (
            <>
              <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>Não foi possível carregar suas peças.</Text>
              <Button label="Tentar de novo" onPress={() => items.refetch()} style={{ alignSelf: "stretch" }} />
            </>
          ) : (
            <ActivityIndicator color={color.brand.primary} />
          )}
        </Centered>
      </Screen>
    );
  }
  return <Flow rows={items.data} />;
}

function Flow({ rows }: { rows: WardrobeItemRow[] }) {
  const { profile } = useSession();
  const weather = useWeather();
  const create = useFirstLook();
  // As categorias a preencher são as da chegada: fotografar uma peça no meio do caminho não muda os passos.
  const [steps] = useState(() => slotsWithoutPieces(rows.filter(isUsable)));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);

  const slot = steps[index];
  const last = index >= steps.length - 1;
  const owned = rows.filter((r) => isUsable(r) && r.category === slot);
  // Fotos enviadas daqui que ainda não viraram peça: esperam a confirmação, estão em processamento ou falharam.
  const photos = (test: (row: WardrobeItemRow) => boolean) => rows.filter(test).length;
  const toConfirm = photos((r) => r.status === "REVIEW_REQUIRED");
  const failed = photos((r) => r.status === "FAILED");
  const inFlight = photos((r) => r.status !== "READY") - toConfirm - failed;
  const photoNotice =
    toConfirm > 0
      ? `${toConfirm === 1 ? "1 foto sua espera" : `${toConfirm} fotos suas esperam`} a sua confirmação`
      : inFlight > 0
        ? `${inFlight === 1 ? "1 foto sua está" : `${inFlight} fotos suas estão`} em preparo`
        : failed > 0
          ? `${failed === 1 ? "1 foto não pôde" : `${failed} fotos não puderam`} ser processada${failed === 1 ? "" : "s"}`
          : null;
  const inSlot = (id: string) => catalogPiece(id)?.attributes.category === slot;
  const count = picked.filter(inSlot).length + owned.length;
  const urls = useSignedUrls(rows.map(thumbnailOf));

  const make = () => {
    const forecast = weather.status === "ready" ? weather.weather : null;
    create.mutate({
      catalogIds: picked,
      routines: profile?.routines ?? [],
      now: { climate: forecast?.climate ?? "MILD", temperatureC: forecast?.temperatureC, period: periodFromHour(new Date().getHours()) },
    });
  };
  // Já há uma peça de cada: não resta o que marcar.
  const started = useRef(false);
  useEffect(() => {
    if (steps.length > 0 || started.current) return;
    started.current = true;
    make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps.length]);

  const picking = create.isIdle && slot !== undefined;
  const back = picking && index > 0;
  useEffect(() => {
    if (!back && !create.isPending) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (back) setIndex((i) => i - 1);
      return true;
    });
    return () => subscription.remove();
  }, [back, create.isPending]);
  useEffect(() => {
    if (index > 0 && slot) AccessibilityInfo.announceForAccessibility(`Passo ${index + 1} de ${steps.length}. ${TITLE[slot]}`);
  }, [index, slot, steps.length]);

  const gesture = <Stack.Screen options={{ gestureEnabled: !back && !create.isPending }} />;

  if (create.isSuccess) {
    return (
      <>
        {gesture}
        <Result generationId={create.data.response.generationId} outfits={different(create.data.response.outfits)} occasion={create.data.request.occasion as Occasion} />
      </>
    );
  }

  if (create.isError) {
    return (
      <Screen
        leading="close"
        onLeading={leave}
        footer={
          <>
            <Button testID="first-look-retry" label="Tentar de novo" onPress={make} />
            <Button variant="text" label="Agora não" onPress={leave} />
          </>
        }
      >
        {gesture}
        <Text accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>O look ainda não saiu</Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          {isNetworkError(create.error) ? "Parece que você está sem conexão. As peças que você marcou não se perdem." : create.error.message}
        </Text>
      </Screen>
    );
  }

  if (!picking) {
    const piecesOf = (category: RequiredSlot) => [
      ...picked.filter((id) => catalogPiece(id)?.attributes.category === category).map(catalogItemId),
      ...rows.filter((r) => isUsable(r) && r.category === category && !(r.catalog_id && picked.includes(r.catalog_id))).flatMap((r) => urls[thumbnailOf(r) ?? ""] ?? []),
    ];
    return (
      <Screen scroll={false}>
        {gesture}
        <LookLoading title="Montando seu primeiro look" pieces={{ top: piecesOf("TOP"), bottom: piecesOf("BOTTOM"), footwear: piecesOf("FOOTWEAR") }} summary="No estilo que você escolheu" />
      </Screen>
    );
  }

  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((p) => p !== id) : [...list, id]));
  const advance = () => {
    track("primeiro_look_passo", { categoria: slot, marcadas: count });
    if (last) make();
    else setIndex(index + 1);
  };
  const skip = () => {
    track("primeiro_look_adiado", { passo: index + 1 });
    leave();
  };
  const options = catalogByStyle(slot, profile?.style_desired).filter((p) => CATALOG_IMAGES[p.id]);
  const chosen = [
    ...picked.map((id) => ({ key: id, name: catalogPiece(id)!.attributes.name, uri: catalogItemId(id) as string | undefined })),
    ...rows.filter((r) => isUsable(r) && steps.includes(r.category as RequiredSlot)).map((r) => ({ key: r.id, name: r.name ?? "Peça", uri: urls[thumbnailOf(r) ?? ""] })),
  ];

  return (
    <Screen
      // Cada passo começa do topo da rolagem.
      key={slot}
      subheader={
        <View style={styles.top}>
          {back && (
            <Pressable testID="first-look-back" accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={14} onPress={() => setIndex(index - 1)}>
              <Text style={{ fontSize: 28, lineHeight: 30, color: color.text.primary }}>‹</Text>
            </Pressable>
          )}
          <View style={styles.bars} accessible accessibilityLabel={`Passo ${index + 1} de ${steps.length}`}>
            {steps.map((s, i) => (
              <View key={s} style={[styles.bar, i <= index && { backgroundColor: color.brand.primary }]} />
            ))}
          </View>
          <Pressable testID="first-look-skip" accessibilityRole="button" hitSlop={14} onPress={skip}>
            <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Agora não</Text>
          </Pressable>
        </View>
      }
      footer={
        <Button
          testID="first-look-continue"
          label={count === 0 ? "Marque pelo menos uma" : last ? "Montar meu primeiro look" : `Continuar com ${count} ${count === 1 ? "peça" : "peças"}`}
          disabled={count === 0}
          onPress={advance}
        />
      }
    >
      {gesture}
      <View style={{ gap: 6 }}>
        <Text style={[typography.titleSection, { fontSize: 14, color: color.text.tertiary }]}>{CATEGORY_LABELS[slot]}</Text>
        <Text testID="first-look-title" accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>{TITLE[slot]}</Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          {last && steps.length > 1 ? "É a última. O look sai em seguida." : "Marque as parecidas com as suas. As fotos ficam para depois."}
        </Text>
      </View>

      <View style={styles.grid}>
        {owned.map((r) => (
          <View key={r.id} style={styles.cell}>
            <View testID={`first-look-own-${r.category}`} accessible accessibilityLabel={`${r.name}, sua peça`} style={[styles.option, styles.optionOn]}>
              <Photo fit="contain" uri={urls[thumbnailOf(r) ?? ""]} style={styles.optionPhoto} />
              <OptionName name={r.name ?? "Sua peça"} />
              <View style={styles.mark}><CheckMark on /></View>
            </View>
          </View>
        ))}
        {options.map(({ id, attributes }) => {
          const on = picked.includes(id);
          return (
            <View key={id} style={styles.cell}>
              <Pressable
                testID={`pick-${id}`}
                accessibilityRole="checkbox"
                accessibilityLabel={attributes.name}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(id)}
                style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && { opacity: 0.8 }]}
              >
                <SuggestedPhoto id={id} style={styles.optionPhoto} />
                <OptionName name={attributes.name} />
                {on && <View style={styles.mark}><CheckMark on /></View>}
              </Pressable>
            </View>
          );
        })}
      </View>

      {photoNotice && (
        <Pressable testID="first-look-pending" accessibilityRole="button" onPress={() => router.push("/pending")}>
          <InfoBox tone="warning">{photoNotice}. Ver ›</InfoBox>
        </Pressable>
      )}
      <Pressable testID="first-look-photo" accessibilityRole="button" onPress={() => router.push({ pathname: "/capture", params: { first: "1" } })} style={({ pressed }) => [styles.photograph, pressed && { opacity: 0.7 }]}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color.brand.primary} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
          <Circle cx={12} cy={13} r={3.5} />
        </Svg>
        <Text style={[typography.titleSection, { flex: 1, fontSize: 15, color: color.text.primary }]}>{slot === "FOOTWEAR" ? "Fotografar o meu" : "Fotografar a minha"}</Text>
        <Text style={{ fontSize: 22, color: color.brand.primary }}>›</Text>
      </Pressable>

      {last && chosen.length > 0 && (
        <View style={styles.summary}>
          <Text testID="first-look-count" style={[typography.titleSection, { color: color.text.primary }]}>
            {`Você marcou ${chosen.length} ${chosen.length === 1 ? "peça" : "peças"}`}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
            {chosen.map((c) => (
              <View key={c.key} style={{ width: 68, gap: 4 }}>
                <Photo fit="contain" uri={c.uri} style={styles.chosen} />
                <Text numberOfLines={1} style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>{capitalize(shortPiece(c.name).noun)}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      )}
    </Screen>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const OptionName = ({ name }: { name: string }) => (
  <Text numberOfLines={3} style={[typography.bodySm, styles.optionName]}>{name}</Text>
);

type Outfit = { id: string; name: string; explanation: string; items: { itemId: string; slot: Slot }[] };

/** Com poucas peças, duas alternativas podem ter as mesmas roupas: "outra combinação" precisa ser outra. */
function different(outfits: Outfit[]): Outfit[] {
  const pieces = (o: Outfit) => o.items.map((i) => i.itemId).sort().join("|");
  return outfits.filter((o, index) => outfits.findIndex((other) => pieces(other) === pieces(o)) === index);
}

function Result({ generationId, outfits, occasion }: { generationId: string; outfits: Outfit[]; occasion: Occasion }) {
  const { profile } = useSession();
  const items = useItems();
  const update = useUpdateLook(generationId);
  const [shown, setShown] = useState(0);
  const look = outfits[shown % Math.max(outfits.length, 1)];
  const rowOf = (id: string) => items.data?.find((i) => i.id === id);
  const urls = useSignedUrls(outfits.flatMap((o) => o.items.map((i) => cutoutOf(rowOf(i.itemId)))));

  // O pedido sempre cabe nas peças marcadas; se ainda assim nada saiu, a tela do look explica.
  useEffect(() => {
    if (!look) router.replace(`/look/${generationId}`);
    else track("primeiro_look_montado");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!look) return null;

  const at = (slot: Slot) => {
    const entry = look.items.find((i) => i.slot === slot);
    const row = entry && rowOf(entry.itemId);
    return (
      row && (
        <Tile key={slot} name={row.name ?? "Peça"} testID={`first-look-${slot}`}>
          <Photo loader fit="contain" uri={urls[cutoutOf(row) ?? ""]} label={row.name ?? undefined} style={styles.boardPhoto} />
        </Tile>
      )
    );
  };
  const style = profile?.primary_desired ? STYLE_LABELS[profile.primary_desired].toLowerCase() : null;
  const wear = () => update.mutate({ id: look.id, patch: { worn_at: new Date().toISOString() } }, { onSuccess: leave });

  return (
    <Screen
      leading="close"
      onLeading={leave}
      footer={
        <>
          {update.isError && <InfoBox tone="error">Não deu para salvar agora. Tente de novo.</InfoBox>}
          <Button testID="first-look-wear" label="Vou usar este" loading={update.isPending} onPress={wear} />
          {outfits.length > 1 && <Button variant="text" testID="first-look-other" label="Ver outra combinação" disabled={update.isPending} onPress={() => setShown(shown + 1)} />}
        </>
      }
    >
      <View style={{ gap: 6 }}>
        <Text testID="first-look-done" accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>Seu primeiro look</Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{`${FOR[occasion]}${style ? `, no estilo ${style} que você escolheu` : ""}.`}</Text>
      </View>
      <Board left={[at("OUTERWEAR"), at("TOP")]} right={[at("BOTTOM"), at("FOOTWEAR")]} />
      <View style={{ gap: 4 }}>
        <Text testID="first-look-name" style={[typography.titleSection, { color: color.text.primary }]}>{look.name}</Text>
        <Text style={[typography.bodyMd, { color: color.text.tertiary }]}>{look.explanation}</Text>
      </View>
      {look.items.some((i) => {
        const row = rowOf(i.itemId);
        return row && isExample(row);
      }) && <InfoBox>As fotos são de exemplo. Troque pelas das suas peças quando quiser.</InfoBox>}
      <ReportContent target="LOOK" targetId={look.id} label="Denunciar esta sugestão" />
    </Screen>
  );
}

const GAP = 10;
const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 14 },
  bars: { flex: 1, flexDirection: "row", gap: 6 },
  bar: { flex: 1, height: 5, borderRadius: 3, backgroundColor: color.border.default },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -GAP / 2, rowGap: GAP },
  cell: { width: "33.33%", paddingHorizontal: GAP / 2 },
  // A borda tem sempre 2 px, para a peça não se mexer ao marcar.
  option: { flexGrow: 1, borderRadius: radius.card, borderWidth: 2, borderColor: color.border.default, backgroundColor: color.background.surface, overflow: "hidden" },
  optionOn: { borderColor: color.brand.primary, backgroundColor: color.surface.selected },
  optionPhoto: { height: 86, margin: 8, marginBottom: 2, borderRadius: 0, backgroundColor: "transparent" },
  optionName: { minHeight: 44, paddingHorizontal: 4, paddingBottom: 6, textAlign: "center", textAlignVertical: "center", color: color.text.primary },
  mark: { position: "absolute", top: 6, right: 6 },
  photograph: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, borderRadius: radius.card, borderWidth: 2, borderStyle: "dashed", borderColor: color.brand.secondary },
  summary: { gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface },
  chosen: { width: 68, height: 68, borderRadius: 12, backgroundColor: color.background.primary },
  boardPhoto: { flex: 1, borderRadius: 0, backgroundColor: "transparent" },
});
