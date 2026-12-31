import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import {
  CATEGORY_LABELS,
  MATERIAL_LABELS,
  STYLE_LABELS,
  WISH_ITEM_ID,
  WISH_VERDICT_LABELS,
  formalityRangeLabel,
  storeNameFromUrl,
  subcategoryLabel,
  thumbnailOf,
  type Category,
  type StoreOffer,
  type Style,
  type WishOutfit,
} from "@vesto/domain";
import {
  ApiError,
  isAnalyzing,
  isSearchingStores,
  useBuyWish,
  useDeleteWish,
  useFindStores,
  useItems,
  usePlanUsage,
  useReanalyzeWish,
  useSignedUrls,
  useStoreSearchUsage,
  useWishes,
  type Wish,
} from "@/lib/api";
import { useSession } from "@/lib/session";
import { Tag } from "@/ui/forms";
import { Button, Card, Centered, InfoBox, Photo, Row, Screen } from "@/ui/kit";
import { ReportContent } from "@/ui/report";
import { blockedByLimit } from "@/lib/paywall";
import { PLAN_LIMITS } from "@vesto/domain";
import { UpgradeHint } from "@/ui/upgrade";
import { color, radius, typography } from "@/ui/theme";
import { wishTitle } from "@/lib/wishlist";

// Detalhe do desejo: a peça, o parecer com os números que o sustentam, as
// combinações com o guarda-roupa e onde encontrar à venda.

const open = (url: string) => Linking.openURL(url).catch(() => Alert.alert("Link", "Não foi possível abrir este endereço."));

export default function WishDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wishes = useWishes();
  const wish = wishes.data?.find((w) => w.id === id);

  if (wishes.isPending) {
    return (
      <Screen leading="back" onLeading={() => router.back()} scroll={false}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (!wish) {
    return (
      <Screen leading="back" onLeading={() => router.back()} scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Esta peça não está mais na sua lista.</Text>
        </Centered>
      </Screen>
    );
  }
  return <Detail wish={wish} />;
}

function Detail({ wish }: { wish: Wish }) {
  const items = useItems();
  const { profile } = useSession();
  const reanalyze = useReanalyzeWish();
  const planUsage = usePlanUsage();
  const analyze = () => {
    if (!blockedByLimit(planUsage.data, "WISH_ANALYSIS")) reanalyze.mutate(wish.id);
  };
  const remove = useDeleteWish();
  const buy = useBuyWish();
  const analyzing = isAnalyzing(wish) || reanalyze.isPending;
  const { attributes, fit, analysis } = wish;
  const ready = wish.status === "READY" && attributes !== null && analysis !== null && !analyzing;
  const bought = wish.purchased_at !== null;

  const wardrobe = new Map((items.data ?? []).map((item) => [item.id, item]));
  const outfits = (analysis?.outfits ?? []).filter((o) => o.items.every((i) => i.itemId === WISH_ITEM_ID || wardrobe.has(i.itemId)));
  const urls = useSignedUrls([wish.image_path, ...outfits.flatMap((o) => o.items.map((i) => thumbnailOf(wardrobe.get(i.itemId))))]);
  const imageUrl = wish.image_path ? urls[wish.image_path] : undefined;

  const confirmRemove = () =>
    Alert.alert("Remover da lista?", "O parecer e as combinações desta peça serão apagados.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Remover",
        style: "destructive",
        onPress: () => remove.mutate(wish, { onSuccess: () => router.back(), onError: (e) => Alert.alert("Lista de desejos", e.message) }),
      },
    ]);

  const confirmBuy = () =>
    Alert.alert("Você comprou esta peça?", "Ela vai para o seu guarda-roupa com a ficha já preenchida. Você confere os dados na próxima tela.", [
      { text: "Ainda não", style: "cancel" },
      {
        text: "Comprei",
        onPress: () =>
          buy.mutate(wish, {
            onSuccess: (itemId) => router.replace(`/review/${itemId}`),
            onError: (e) => Alert.alert("Lista de desejos", e.message),
          }),
      },
    ]);

  const target = profile?.primary_desired as Style | null | undefined;

  return (
    <Screen
      title={ready || bought ? undefined : "Peça desejada"}
      leading="back"
      onLeading={() => router.back()}
      footer={
        ready && !bought ? <Button testID="wish-buy" label="Comprei esta peça" loading={buy.isPending} onPress={confirmBuy} /> : undefined
      }
    >
      {wish.image_path ? (
        <Photo uri={imageUrl} loader fit="contain" style={styles.photo} label={wishTitle(wish)} />
      ) : attributes ? (
        <View style={styles.swatchRow}>
          <View style={[styles.swatch, { backgroundColor: attributes.colorPrimary.hex }]} />
          <Text style={[typography.bodySm, { color: color.text.secondary, flex: 1 }]}>{wish.verdict || !ready ? "Sem foto. A análise foi feita pela descrição." : "Sem foto. Peça sugerida para completar um look."}</Text>
        </View>
      ) : null}

      <View style={{ gap: 6 }}>
        <Text testID="wish-title" accessibilityRole="header" style={[typography.headingMd, { color: color.text.primary }]}>
          {wishTitle(wish)}
        </Text>
        {attributes && (
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
            {subcategoryLabel(attributes.subcategory)} · {attributes.colorPrimary.name}
            {wish.page?.price ? ` · ${wish.page.price}` : ""}
          </Text>
        )}
        {wish.description && wish.verdict && attributes && (
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Você descreveu: “{wish.description}”</Text>
        )}
        {bought && <Tag tone="dark" label="Você comprou esta peça" />}
      </View>

      {analyzing && (
        <View testID="wish-analyzing" accessibilityRole="progressbar" accessibilityLabel="Analisando a peça" style={styles.waiting}>
          <ActivityIndicator color={color.brand.primary} />
          <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 16 }]}>Analisando a peça</Text>
          <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
            Estamos comparando com o seu estilo e com cada peça do seu guarda-roupa. Leva alguns segundos.
          </Text>
        </View>
      )}

      {!analyzing && !ready && (
        <>
          <InfoBox tone="warning">{wish.failure_reason ?? "A análise não terminou. Tente de novo."}</InfoBox>
          <Button testID="wish-retry" label="Tentar de novo" onPress={analyze} />
          <Button variant="danger" label="Remover da lista" onPress={confirmRemove} />
        </>
      )}

      {ready && fit && (
        <>
          <View testID="wish-verdict" style={styles.verdict}>
            <Tag tone="light" label={wish.verdict ? WISH_VERDICT_LABELS[wish.verdict] : "Sugestão do Vestory"} />
            <Text style={[typography.headingSm, { color: color.text.onPrimary, lineHeight: 27 }]}>{analysis.headline}</Text>
            <Text style={[typography.bodyLg, { color: color.text.onPrimaryMuted }]}>{analysis.summary}</Text>
            <View style={styles.stats}>
              <Stat value={fit.styleFit === null ? "–" : `${fit.styleFit}%`} label={target ? `do estilo ${STYLE_LABELS[target].toLowerCase()}` : "do estilo desejado"} />
              <Stat value={fit.pairTotal === 0 ? "–" : `${fit.pairCount}/${fit.pairTotal}`} label="peças suas combinam" />
              <Stat value={fit.outfitCount >= 999 ? "999+" : String(fit.outfitCount)} label={fit.outfitCount === 1 ? "look novo" : "looks novos"} />
            </View>
          </View>

          {wish.verdict && <ReportContent target="WISH" targetId={wish.id} label="Denunciar este parecer" />}

          {fit.wardrobeCount < 8 && (
            <InfoBox>
              Com {fit.wardrobeCount === 0 ? "nenhuma peça cadastrada" : `só ${fit.wardrobeCount} ${fit.wardrobeCount === 1 ? "peça cadastrada" : "peças cadastradas"}`}, a
              comparação ainda diz pouco. Cadastre mais peças e analise de novo.
            </InfoBox>
          )}
          {fit.styleFit === null && <InfoBox>Faça o teste de estilo no Perfil para o app medir o quanto esta peça combina com o estilo que você quer.</InfoBox>}

          {analysis.reasons.length > 0 && <Points title="A favor" mark="✓" items={analysis.reasons} />}
          {(analysis.cautions.length > 0 || fit.similar.length > 0 || fit.avoidedColor) && (
            <Points
              title="Pontos de atenção"
              mark="!"
              items={[
                ...(fit.similar.length > 0 ? [`Você já tem algo parecido: ${fit.similar.map((s) => s.name).join(", ")}.`] : []),
                ...(fit.avoidedColor ? ["A cor principal está entre as que você disse que evita."] : []),
                ...analysis.cautions,
              ]}
            />
          )}

          <View style={{ gap: 12 }}>
            <Text style={[typography.titleSection, { color: color.text.primary }]}>Combinações com o que você tem</Text>
            {outfits.length === 0 ? (
              <Text testID="wish-no-outfits" style={[typography.bodyLg, { color: color.text.secondary }]}>
                Ainda não dá para fechar um look com ela: falta parte de cima, parte de baixo ou calçado que combine no seu guarda-roupa.
              </Text>
            ) : (
              outfits.map((outfit, index) => (
                <OutfitCard
                  key={`${outfit.name}-${index}`}
                  outfit={outfit}
                  wishUrl={imageUrl}
                  wishColor={attributes.colorPrimary.hex}
                  thumb={(itemId) => urls[thumbnailOf(wardrobe.get(itemId)) ?? ""]}
                  name={(itemId) => (itemId === WISH_ITEM_ID ? attributes.name : (wardrobe.get(itemId)?.name ?? "Peça"))}
                />
              ))
            )}
          </View>

          {fit.pairs.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={[typography.titleSection, { color: color.text.primary }]}>Com o que ela combina</Text>
              <Card>
                {fit.pairs.map((pair, index) => (
                  <Row
                    key={pair.category}
                    label={CATEGORY_LABELS[pair.category as Category] ?? pair.category}
                    value={`${pair.matching} de ${pair.total}`}
                    last={index === fit.pairs.length - 1}
                  />
                ))}
              </Card>
            </View>
          )}

          <Stores wish={wish} />

          <View style={{ gap: 8 }}>
            <Text style={[typography.titleSection, { color: color.text.primary }]}>Como lemos a peça</Text>
            <Card>
              <Row label="Tipo" value={subcategoryLabel(attributes.subcategory)} />
              <Row label="Cor" value={attributes.colorPrimary.name} swatch={attributes.colorPrimary.hex} />
              <Row label="Formalidade" value={formalityRangeLabel(attributes.formalityMin, attributes.formalityMax)} />
              <Row label="Material" value={MATERIAL_LABELS[attributes.material]} tag={attributes.materialInferred ? "Estimado" : undefined} last />
            </Card>
          </View>

          <Button testID="wish-reanalyze" variant="secondary" label={wish.verdict ? "Analisar de novo" : "Pedir a análise completa"} onPress={analyze} />
          <Button testID="wish-remove" variant="danger" label="Remover da lista" onPress={confirmRemove} />
        </>
      )}
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View accessible accessibilityLabel={`${value} ${label}`} style={{ flex: 1, gap: 2 }}>
      <Text style={{ fontFamily: typography.headingXl.fontFamily, fontSize: 24, color: color.text.onPrimary }}>{value}</Text>
      <Text style={[typography.bodySm, { color: color.text.onPrimaryMuted, fontSize: 12, lineHeight: 16 }]}>{label}</Text>
    </View>
  );
}

function Points({ title, mark, items }: { title: string; mark: string; items: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[typography.titleSection, { color: color.text.primary }]}>{title}</Text>
      {items.map((item) => (
        <View key={item} style={{ flexDirection: "row", gap: 10 }}>
          <Text style={[typography.bodyLg, { color: mark === "!" ? color.feedback.warningText : color.brand.primary, width: 14, textAlign: "center" }]}>{mark}</Text>
          <Text style={[typography.bodyLg, { color: color.text.primary, flex: 1 }]}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

function OutfitCard({
  outfit,
  wishUrl,
  wishColor,
  thumb,
  name,
}: {
  outfit: WishOutfit;
  wishUrl?: string;
  wishColor: string;
  thumb: (itemId: string) => string | undefined;
  name: (itemId: string) => string;
}) {
  return (
    <View testID="wish-outfit" style={styles.outfit}>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 16 }]}>{outfit.name}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {outfit.items.map((item) => {
          const isWish = item.itemId === WISH_ITEM_ID;
          const uri = isWish ? wishUrl : thumb(item.itemId);
          return (
            <View key={item.itemId} style={{ flex: 1, maxWidth: 84, gap: 4 }}>
              {isWish && !uri ? (
                <View style={[styles.outfitThumb, { backgroundColor: wishColor }, styles.wishThumb]} />
              ) : (
                <Photo uri={uri} style={[styles.outfitThumb, isWish && styles.wishThumb]} label={name(item.itemId)} />
              )}
              <Text numberOfLines={2} style={[typography.bodySm, { color: isWish ? color.brand.primary : color.text.secondary, fontSize: 11, lineHeight: 14 }]}>
                {isWish ? "Nova" : name(item.itemId)}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>{outfit.explanation}</Text>
    </View>
  );
}

function Stores({ wish }: { wish: Wish }) {
  const find = useFindStores();
  const usage = useStoreSearchUsage();
  const searching = isSearchingStores(wish) || find.isPending;
  const exhausted = usage.data ? usage.data.used >= usage.data.limit : false;
  const searched = wish.stores_status === "READY";

  const search = () =>
    find.mutate(wish.id, {
      onError: (e) => {
        if (!(e instanceof ApiError) || e.code !== "STORE_SEARCH_LIMIT_REACHED") return;
        Alert.alert("Busca em lojas", e.message);
      },
    });

  return (
    <View style={{ gap: 10 }}>
      <Text style={[typography.titleSection, { color: color.text.primary }]}>Onde encontrar</Text>
      {wish.product_url && (
        <Offer
          testID="wish-saved-link"
          offer={{ store: wish.page?.site ?? storeNameFromUrl(wish.product_url), title: "Link que você salvou", url: wish.product_url, price: wish.page?.price ?? null }}
        />
      )}
      {searching ? (
        <View testID="wish-stores-searching" accessibilityRole="progressbar" accessibilityLabel="Buscando em lojas" style={styles.searching}>
          <ActivityIndicator color={color.brand.primary} />
          <Text style={[typography.bodySm, { color: color.text.secondary, flex: 1 }]}>Buscando em lojas. Pode levar até um minuto.</Text>
        </View>
      ) : (
        <>
          {wish.stores.map((offer) => (
            <Offer key={offer.url} testID="wish-offer" offer={offer} />
          ))}
          {wish.stores_note && (searched || wish.stores_status === "FAILED") && (
            <InfoBox tone={wish.stores_status === "FAILED" ? "warning" : "neutral"}>{wish.stores_note}</InfoBox>
          )}
          {searched && wish.stores.length > 0 && (
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>
              Resultados encontrados na web pela IA. Podem ser peças parecidas, e não a mesma; confira preço, tamanho e disponibilidade na loja.
            </Text>
          )}
          <Button
            testID="wish-find-stores"
            variant="secondary"
            label={searched ? "Buscar de novo" : "Buscar em lojas"}
            disabled={exhausted}
            onPress={search}
          />
          {usage.data && (
            <Text testID="wish-store-usage" style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
              {exhausted ? "Você usou todas as buscas deste mês." : `${usage.data.used} de ${usage.data.limit} buscas usadas este mês`}
            </Text>
          )}
          {exhausted && <UpgradeHint>{`No Premium são ${PLAN_LIMITS.PREMIUM.storeSearchesPerMonth} buscas em lojas por mês.`}</UpgradeHint>}
        </>
      )}
    </View>
  );
}

function Offer({ offer, testID }: { offer: StoreOffer; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${offer.store}: ${offer.title}${offer.price ? `, ${offer.price}` : ""}`}
      accessibilityHint="Abre a página da loja no navegador"
      onPress={() => open(offer.url)}
      style={({ pressed }) => [styles.offer, pressed && { opacity: 0.8 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[typography.bodySm, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>
          {offer.store}
        </Text>
        <Text numberOfLines={2} style={[typography.bodyLg, { color: color.text.primary }]}>
          {offer.title}
        </Text>
        {offer.price && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{offer.price}</Text>}
      </View>
      <Text style={{ fontSize: 18, color: color.text.secondary }}>↗</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  photo: { height: 300, borderRadius: radius.card, backgroundColor: color.background.surface },
  swatchRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  swatch: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: color.border.default },
  waiting: { alignItems: "center", gap: 10, paddingVertical: 32, paddingHorizontal: 12 },
  verdict: { backgroundColor: color.brand.primary, borderRadius: radius.card, padding: 18, gap: 12 },
  stats: { flexDirection: "row", gap: 12, borderTopWidth: 1, borderTopColor: color.brand.primaryMid, paddingTop: 14, marginTop: 2 },
  outfit: { borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, padding: 14, gap: 10 },
  outfitThumb: { aspectRatio: 0.82, borderRadius: 10 },
  wishThumb: { borderWidth: 2, borderColor: color.brand.primary },
  searching: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.control, backgroundColor: color.surface.selected },
  offer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.background.surface,
  },
});
