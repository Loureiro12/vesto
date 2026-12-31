import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import {
  AVAILABILITY_LABELS,
  CATEGORY_LABELS,
  OUTFIT_TYPE_LABELS,
  REQUIRED_SLOTS,
  catalogFor,
  catalogPiece,
  cutoutOf,
  formalityRange,
  parseSuggestions,
  refreshSuggestions,
  rowToWardrobeItem,
  selectCandidates,
  swapSuggestion,
  type GenerateLooksRequest,
  type MissingCategory,
  type RequiredSlot,
  type Slot,
  type SuggestedItem,
  type WardrobeItem,
} from "@vesto/domain";
import {
  ApiError,
  isNetworkError,
  useAddCatalogWishes,
  useGenerateLooks,
  useItems,
  useSaveSuggestions,
  useSetAvailability,
  useSignedUrls,
  useSuggestLooks,
  type SavedGeneration,
} from "@/lib/api";
import { track } from "@/lib/analytics";
import { openPaywall } from "@/lib/paywall";
import { useSession } from "@/lib/session";
import { Sheet, Tag } from "./forms";
import { Button, Centered, InfoBox, Photo, Screen, Segmented } from "./kit";
import { LookLoading } from "./look-loading";
import { OfflineScreen } from "./offline";
import { ReportContent } from "./report";
import { GarmentShape, SuggestedPhoto } from "./suggested-piece";
import { color, radius, typography } from "./theme";

// Tela 23 (Look com peça faltando). Em vez de só avisar o que falta, o app
// mostra como o look ficaria. Conforme o guarda-roupa de agora, uma de quatro:
// - faltam uma ou duas peças: as da pessoa, completadas com sugestões;
// - nenhuma peça: um look inteiro sugerido, como lista do que cadastrar;
// - a peça existe, mas o clima, a ocasião ou a lavanderia a tirou: a pessoa decide usar;
// - nada mais falta (acabou de cadastrar): gerar o look de verdade.

type Props = { data: SavedGeneration; context: string };

const leave = () => (router.canGoBack() ? router.back() : router.replace("/looks"));
const lower = (slot: RequiredSlot) => CATEGORY_LABELS[slot].toLowerCase();

export function MissingLook({ data, context }: Props) {
  const items = useItems();
  const { profile } = useSession();
  const generate = useGenerateLooks();
  const setAvailability = useSetAvailability();
  const { mutate: requestSuggestions, ...suggest } = useSuggestLooks(data.id);
  const [wantIdeas, setWantIdeas] = useState(false);

  const wardrobe = useMemo(
    () => (items.data ?? []).filter((i) => i.status === "READY").map(rowToWardrobeItem).filter((i): i is WardrobeItem => i !== null),
    [items.data],
  );
  // O perfil fica de fora do novo pedido: o servidor usa o estilo atual.
  const request = useMemo((): GenerateLooksRequest => {
    const { requiredItemId, ...rest } = data.request;
    const usable = wardrobe.some((i) => i.id === requiredItemId && i.availability === "AVAILABLE" && i.category !== "FULL_BODY");
    return usable ? { ...rest, requiredItemId } : rest;
  }, [data.request, wardrobe]);
  const { candidates, missingCategories: missing } = useMemo(() => selectCandidates(wardrobe, request), [wardrobe, request]);
  const looks = useMemo(() => refreshSuggestions(parseSuggestions(data.suggestions), candidates), [data.suggestions, candidates]);

  const urls = useSignedUrls((items.data ?? []).map(cutoutOf));
  const rowOf = (id: string) => items.data?.find((i) => i.id === id);
  const photoOf = (id: string) => urls[cutoutOf(rowOf(id)) ?? ""];
  const photosOf = (slot: Slot) => candidates.filter((c) => c.category === slot).flatMap((c) => photoOf(c.id) ?? []);

  const blocked = missing.length > 0 && missing.every((m) => m.reason !== "NONE_OWNED") && !wantIdeas;
  const needsIdeas = items.isSuccess && missing.length > 0 && !blocked && looks.length === 0;
  // Uma vez por abertura: se falhar, o botão "Tentar de novo" chama outra vez.
  const asked = useRef(false);
  useEffect(() => {
    if (!needsIdeas || asked.current) return;
    asked.current = true;
    requestSuggestions();
  }, [needsIdeas, requestSuggestions]);

  const submit = (relaxCategories?: RequiredSlot[]) => {
    const { profile: _profile, ...input } = request;
    generate.mutate(
      { ...input, relaxCategories },
      {
        onSuccess: (response) => router.replace(`/look/${response.generationId}`),
        onError: (error) => {
          if (error instanceof ApiError && error.code === "GENERATION_LIMIT_REACHED") {
            generate.reset();
            openPaywall({ name: "limit", kind: "GENERATION" });
          }
        },
      },
    );
  };

  if (generate.isError && isNetworkError(generate.error)) return <OfflineScreen action="gerar looks" onRetry={() => generate.reset()} />;
  if (generate.isPending || (needsIdeas && !suggest.isError)) {
    return (
      <Screen scroll={false}>
        <LookLoading
          title={generate.isPending ? undefined : "Procurando combinações"}
          pieces={{ top: photosOf("TOP"), bottom: photosOf("BOTTOM"), footwear: photosOf("FOOTWEAR") }}
          summary={context}
        />
      </Screen>
    );
  }
  if (items.isPending) {
    return (
      <Screen leading="back" onLeading={leave}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }

  const error = generate.error ?? setAvailability.error;
  const problem = error && <InfoBox tone="error">{error.message}</InfoBox>;
  const mine = (item: WardrobeItem, label = "Sua peça", tone: "brand" | "warning" = "brand") => (
    <Tile key={item.category} label={label} tone={tone} name={item.name} testID={`own-${item.category}`}>
      {cutoutOf(rowOf(item.id)) ? (
        <Photo uri={photoOf(item.id)} fit="contain" label={item.name} style={styles.photo} />
      ) : (
        <View style={styles.photo}>
          <GarmentShape category={item.category} subcategory={item.subcategory} hex={item.colorPrimary.hex} />
        </View>
      )}
    </Tile>
  );
  const newest = (slot: Slot) => candidates.filter((c) => c.category === slot).at(-1);

  if (missing.length === 0) {
    const [top, bottom, shoes] = REQUIRED_SLOTS.map((slot) => newest(slot)!);
    return (
      <Screen centeredTitle title={context} leading="back" onLeading={leave} footer={<>{problem}<Button testID="generate-ready" label="Gerar meus looks" onPress={() => submit()} /></>}>
        <Heading testID="missing-title" title="Agora dá para montar" subtitle="Você já tem todas as peças. O app cria os looks só com elas." />
        <Board left={[mine(top!)]} right={[mine(bottom!), mine(shoes!)]} />
      </Screen>
    );
  }

  if (blocked) {
    const picks = new Map(missing.map((m) => [m.category, blockedPiece(m, wardrobe)]));
    const unavailable = missing.filter((m) => m.reason === "UNAVAILABLE");
    const use = async () => {
      track("peca_liberada", { motivos: missing.map((m) => m.reason).join(",") });
      try {
        for (const m of unavailable) await setAvailability.mutateAsync({ id: picks.get(m.category)!.id, availability: "AVAILABLE" });
      } catch {
        return; // O aviso aparece na própria tela.
      }
      submit(missing.map((m) => m.category));
    };
    const tiles = REQUIRED_SLOTS.map((slot) => {
      const cause = missing.find((m) => m.category === slot);
      return cause ? mine(picks.get(slot)!, blockedLabel(cause, picks.get(slot)!, request), "warning") : mine(newest(slot)!);
    });
    return (
      <Screen
        centeredTitle
        title={context}
        leading="back"
        onLeading={leave}
        footer={
          <>
            {problem}
            <Button testID="use-anyway" label={unavailable.length > 0 ? "Marcar como disponível e gerar" : "Usar mesmo assim e gerar"} loading={setAvailability.isPending} onPress={() => void use()} />
            <Button variant="text" testID="want-ideas" label="Ver outras sugestões" onPress={() => setWantIdeas(true)} />
          </>
        }
      >
        <Heading
          testID="missing-title"
          title={missing.length === 1 ? "Você tem a peça que falta" : "Você tem as peças que faltam"}
          subtitle={
            unavailable.length === missing.length
              ? "É só confirmar que já dá para usar."
              : missing.length === 1
                ? "Ela só não é a ideal para hoje. Você decide."
                : "Elas só não são as ideais para hoje. Você decide."
          }
        />
        <Board left={[tiles[0]]} right={[tiles[1], tiles[2]]} />
        <InfoBox tone="warning">{missing.map((m) => m.message).join(" ")}</InfoBox>
      </Screen>
    );
  }

  // A sugestão não veio (sem rede, por exemplo).
  if (looks.length === 0) {
    return (
      <Screen
        centeredTitle
        title={context}
        leading="back"
        onLeading={leave}
        footer={
          <>
            <Button testID="retry-ideas" label="Tentar de novo" onPress={() => requestSuggestions()} />
            <Button variant="secondary" label="Cadastrar uma peça" onPress={() => photograph(data.id)} />
          </>
        }
      >
        <Heading testID="missing-title" title="Falta peça para este look" subtitle="Não conseguimos buscar combinações agora." />
        <InfoBox>{missing.map((m) => m.message).join(" ")}</InfoBox>
      </Screen>
    );
  }

  return (
    <Ideas
      data={data}
      context={context}
      looks={looks}
      missing={missing}
      options={(slot) => catalogFor(request, [slot], { avoidedColors: profile?.avoided_colors ?? [], restrictions: profile?.restrictions ?? [] })}
      tile={(id) => {
        const item = candidates.find((c) => c.id === id);
        return item ? mine(item) : null;
      }}
      problem={problem}
    />
  );
}

const photograph = (generationId: string) => {
  track("sugestao_tenho_parecida");
  router.push({ pathname: "/capture", params: { look: generationId } });
};

/** A peça da categoria que mais fácil resolve: a que foi barrada pelo motivo informado, a mais nova. */
function blockedPiece(cause: MissingCategory, wardrobe: WardrobeItem[]): WardrobeItem {
  const owned = wardrobe.filter((i) => i.category === cause.category);
  const fits = cause.reason === "UNAVAILABLE" ? owned.filter((i) => i.availability !== "AVAILABLE") : owned.filter((i) => i.availability === "AVAILABLE");
  // Arquivada só se não houver outra: a pessoa guardou de propósito.
  return fits.filter((i) => i.availability !== "ARCHIVED").at(-1) ?? fits.at(-1) ?? owned.at(-1)!;
}

function blockedLabel(cause: MissingCategory, item: WardrobeItem, request: GenerateLooksRequest): string {
  if (cause.reason === "UNAVAILABLE") return AVAILABILITY_LABELS[item.availability];
  const [min] = formalityRange(request);
  if (item.formalityMax < min) return "Casual demais";
  if (cause.reason === "OCCASION" && item.climates.includes(request.climate)) return "Formal demais";
  if (request.climate === "HOT") return "Quente para hoje";
  return request.climate === "COLD" || !item.climates.includes("COLD") ? "Leve para hoje" : "Quente para hoje";
}

type IdeasProps = Props & {
  looks: ReturnType<typeof refreshSuggestions>;
  missing: MissingCategory[];
  options: (slot: RequiredSlot) => ReturnType<typeof catalogFor>;
  tile: (itemId: string) => ReactNode;
  problem: ReactNode;
};

/** Look completado com sugestões. Sem nenhuma peça da pessoa, vira a lista do que cadastrar. */
function Ideas({ data, context, looks, missing, options, tile, problem }: IdeasProps) {
  const save = useSaveSuggestions(data.id);
  const wish = useAddCatalogWishes();
  const [selected, setSelected] = useState(looks[0]!.type);
  const [open, setOpen] = useState<RequiredSlot | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const look = looks.find((l) => l.type === selected) ?? looks[0]!;
  const itemAt = (slot: Slot) => look.items.find((i) => i.slot === slot);
  const suggested = look.items.filter((i) => i.catalogId !== null);
  const own = look.items.filter((i) => i.itemId !== null);
  const starting = own.length === 0;
  const count = suggested.length;
  const openPiece = open ? catalogPiece(itemAt(open)?.catalogId) : undefined;
  const wishKey = suggested.map((i) => i.catalogId).join("|");

  const close = () => {
    setOpen(null);
    setSwapping(false);
    wish.reset();
  };
  const buy = () => {
    if (!openPiece) return;
    track("sugestao_quero_comprar", { peca: openPiece.id });
    wish.mutate([openPiece.id], {
      onSuccess: ([id]) => {
        close();
        router.push(`/wishlist/${id}`);
      },
    });
  };
  const swap = (catalogId: string) => {
    track("sugestao_trocada", { peca: catalogId });
    save.mutate(looks.map((l) => (l === look ? swapSuggestion(l, open!, catalogId) : l)));
    close();
  };
  const place = (item: SuggestedItem | undefined) => {
    if (!item) return null;
    if (item.itemId) return tile(item.itemId);
    return (
      <Tile key={item.slot} dashed label="Sugestão" tone="warning" name={catalogPiece(item.catalogId)!.attributes.name} testID={`suggested-${item.slot}`} onPress={() => setOpen(item.slot as RequiredSlot)}>
        <SuggestedPhoto id={item.catalogId!} style={styles.photo} />
      </Tile>
    );
  };

  return (
    <Screen
      centeredTitle
      title={context}
      leading="back"
      onLeading={leave}
      footer={
        starting ? (
          <>
            {problem}
            <Button testID="photo-first" label="Fotografar a primeira peça" onPress={() => photograph(data.id)} />
            <Button variant="text" testID="change-occasion" label="Mudar a ocasião" onPress={() => router.replace("/create-look")} />
          </>
        ) : (
          <>
            {problem}
            {wish.isError && !open && <InfoBox tone="error">{wish.error.message}</InfoBox>}
            <Button testID="photo-similar" label={count === 1 ? "Fotografar uma parecida" : "Fotografar peças parecidas"} onPress={() => photograph(data.id)} />
            {saved === wishKey ? (
              <Button variant="text" testID="open-wishes" label={count === 1 ? "Salva nos desejos. Ver lista" : "Salvas nos desejos. Ver lista"} onPress={() => router.push("/wishlist")} />
            ) : (
              <Button
                variant="text"
                testID="save-wishes"
                label={count === 1 ? "Salvar nos desejos" : `Salvar as ${count} nos desejos`}
                loading={wish.isPending && !open}
                onPress={() => wish.mutate(suggested.map((i) => i.catalogId!), { onSuccess: () => setSaved(wishKey) })}
              />
            )}
          </>
        )
      }
    >
      {starting ? (
        <Heading testID="missing-title" title="Comece por este look" subtitle="É uma ideia no seu estilo. Cadastre peças parecidas e ele vira seu." />
      ) : (
        <Heading
          testID="missing-title"
          title={missing.length === 1 ? "Falta só 1 peça" : `Faltam só ${missing.length} peças`}
          subtitle={own.length === 1 ? "Usamos uma peça sua e sugerimos o resto do look." : "Usamos as suas peças e sugerimos o resto do look."}
        />
      )}
      {looks.length > 1 && (
        <Segmented testID="idea" value={look.type} onChange={setSelected} options={looks.map((l) => ({ value: l.type, label: OUTFIT_TYPE_LABELS[l.type] }))} />
      )}

      {starting ? (
        <>
          <View style={{ gap: 10 }}>
            {REQUIRED_SLOTS.map((slot) => {
              const piece = catalogPiece(itemAt(slot)?.catalogId);
              return (
                piece && (
                  <View key={slot} style={[styles.tile, styles.dashed, styles.step]}>
                    <Pressable
                      testID={`suggested-${slot}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${CATEGORY_LABELS[slot]}: ${piece.attributes.name}. Ver opções`}
                      onPress={() => setOpen(slot)}
                      style={({ pressed }) => [styles.stepMain, pressed && { opacity: 0.6 }]}
                    >
                      <SuggestedPhoto id={piece.id} style={styles.stepPhoto} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[typography.bodySm, { color: color.text.secondary }]}>{CATEGORY_LABELS[slot]}</Text>
                        <Text style={[typography.titleSection, { color: color.text.primary }]}>{piece.attributes.name}</Text>
                      </View>
                    </Pressable>
                    <Pressable
                      testID={`have-${slot}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Tenho: fotografar ${piece.attributes.name}`}
                      hitSlop={8}
                      onPress={() => photograph(data.id)}
                      style={styles.have}
                    >
                      <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Tenho</Text>
                    </Pressable>
                  </View>
                )
              );
            })}
          </View>
          <View accessible accessibilityLabel="0 de 3 peças cadastradas" style={styles.progress}>
            {REQUIRED_SLOTS.map((slot) => (
              <View key={slot} style={styles.bar} />
            ))}
            <Text style={[typography.bodyMd, { color: color.text.tertiary, fontFamily: typography.button.fontFamily }]}>0 de 3 peças</Text>
          </View>
        </>
      ) : (
        <Board left={[place(itemAt("TOP")), place(itemAt("OUTERWEAR"))]} right={[place(itemAt("BOTTOM")), place(itemAt("FOOTWEAR"))]} />
      )}
      {look.explanation !== "" && (
        <View style={{ gap: 4 }}>
          <Text testID="idea-name" style={[typography.titleSection, { color: color.text.primary }]}>{look.name}</Text>
          <Text style={[typography.bodyMd, { color: color.text.tertiary }]}>{look.explanation}</Text>
        </View>
      )}
      {save.isError && <InfoBox tone="error">{save.error.message}</InfoBox>}
      <ReportContent target="LOOK" targetId={data.id} label="Denunciar esta sugestão" />

      <Sheet visible={open !== null} onClose={close}>
        {open && openPiece && (
          <>
            <View style={styles.sheetHead}>
              <View style={[styles.tile, styles.dashed, styles.sheetPhoto]}>
                <SuggestedPhoto id={openPiece.id} style={{ flex: 1 }} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Tag label="Sugestão" tone="warning" />
                <Text testID="suggestion-name" accessibilityRole="header" style={[typography.headingSm, { color: color.text.primary }]}>{openPiece.attributes.name}</Text>
                <Text style={[typography.bodyMd, { color: color.text.secondary }]}>{CATEGORY_LABELS[open]}</Text>
              </View>
            </View>
            {swapping ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, flexGrow: 0 }} contentContainerStyle={styles.swapList}>
                {options(open)
                  .filter((p) => p.id !== openPiece.id)
                  .map((p) => (
                    <Pressable key={p.id} testID={`swap-${p.id}`} accessibilityRole="button" accessibilityLabel={`Usar ${p.attributes.name}`} onPress={() => swap(p.id)} style={({ pressed }) => [styles.tile, styles.swapTile, pressed && styles.pressed]}>
                      <SuggestedPhoto id={p.id} style={{ height: 88 }} />
                      <Text numberOfLines={2} style={[typography.bodySm, { color: color.text.primary, textAlign: "center", minHeight: 38 }]}>{p.attributes.name}</Text>
                    </Pressable>
                  ))}
              </ScrollView>
            ) : (
              <View style={{ gap: 10 }}>
                <Option
                  testID="option-have"
                  icon="camera"
                  title="Tenho uma parecida"
                  detail="Fotografe e o look usa a sua."
                  onPress={() => {
                    close();
                    photograph(data.id);
                  }}
                />
                <Option testID="option-buy" icon="bag" title="Quero comprar" detail="Salve nos desejos e veja lojas." busy={wish.isPending} onPress={buy} />
                <Option testID="option-swap" icon="swap" title="Trocar a sugestão" detail={`Ver outras opções de ${lower(open)}.`} onPress={() => setSwapping(true)} />
              </View>
            )}
            {wish.isError && <InfoBox tone="error">{wish.error.message}</InfoBox>}
            <Button variant="text" testID="suggestion-close" label={swapping ? "Voltar" : "Fechar"} onPress={swapping ? () => setSwapping(false) : close} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}

function Heading({ title, subtitle, testID }: { title: string; subtitle: string; testID: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text testID={testID} accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>{title}</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{subtitle}</Text>
    </View>
  );
}

export function Board({ left, right }: { left: ReactNode[]; right: ReactNode[] }) {
  return (
    <View style={styles.board}>
      <View style={{ flex: 1.15, gap: 10 }}>{left}</View>
      <View style={{ flex: 1, gap: 10 }}>{right}</View>
    </View>
  );
}

/** Peça no quadro: borda cheia para a da pessoa, tracejada para a sugestão. */
export function Tile({ label, tone = "brand", name, dashed, onPress, testID, children }: { label?: string; tone?: "brand" | "warning"; name: string; dashed?: boolean; onPress?: () => void; testID: string; children: ReactNode }) {
  return (
    <Pressable
      testID={testID}
      disabled={!onPress}
      accessible
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${label ? `${label}: ` : ""}${name}${onPress ? ". Ver opções" : ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, styles.boardTile, dashed && styles.dashed, pressed && styles.pressed]}
    >
      {label && <Tag label={label} tone={tone} />}
      {children}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text numberOfLines={2} style={[typography.bodyMd, { flex: 1, lineHeight: 18, color: color.text.primary, fontFamily: typography.button.fontFamily }]}>{name}</Text>
        {onPress && <Chevron />}
      </View>
    </Pressable>
  );
}

function Chevron() {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path d="M9 5l7 7-7 7" stroke={color.brand.primary} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const OPTION_ICONS = { camera: "M4 8h3l2-3h6l2 3h3v11H4z", bag: "M5 8h14l1 12H4zM9 10V7a3 3 0 0 1 6 0v3", swap: "M4 9h14l-3-3M20 15H6l3 3" } as const;

function Option({ icon, title, detail, onPress, busy, testID }: { icon: keyof typeof OPTION_ICONS; title: string; detail: string; onPress: () => void; busy?: boolean; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.tile, styles.option, pressed && styles.pressed]}>
      <View style={styles.optionIcon}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color.brand.primary} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <Path d={OPTION_ICONS[icon]} />
          {icon === "camera" && <Circle cx={12} cy={13} r={3.5} />}
        </Svg>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>{title}</Text>
        <Text style={[typography.bodySm, { color: color.text.secondary }]}>{detail}</Text>
      </View>
      {busy ? <ActivityIndicator color={color.brand.primary} /> : <Chevron />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  board: { height: 324, flexDirection: "row", gap: 10 },
  // A borda tem sempre 2 px, para a peça sugerida e a da pessoa ficarem alinhadas.
  tile: { borderRadius: radius.card, borderWidth: 2, borderColor: color.border.default, backgroundColor: color.background.surface, padding: 10, gap: 6 },
  boardTile: { flex: 1 },
  dashed: { borderStyle: "dashed", borderColor: color.brand.secondary },
  pressed: { borderColor: color.brand.primary, backgroundColor: color.surface.selected },
  photo: { flex: 1, borderRadius: 0, backgroundColor: "transparent" },
  step: { minHeight: 92, flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 4 },
  stepMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 },
  have: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10 },
  stepPhoto: { width: 76, height: 72 },
  progress: { flexDirection: "row", alignItems: "center", gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: color.border.default, marginRight: 2 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 8 },
  sheetPhoto: { width: 92, height: 104 },
  option: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 12 },
  optionIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: color.surface.selected, alignItems: "center", justifyContent: "center" },
  swapList: { gap: 10, paddingHorizontal: 24 },
  swapTile: { width: 124 },
});
