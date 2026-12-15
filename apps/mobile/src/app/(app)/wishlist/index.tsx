import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WISH_LIMITS, WISH_VERDICT_LABELS, subcategoryLabel } from "@vesto/domain";
import { isAnalyzing, useSignedUrls, useWishes, type Wish } from "@/lib/api";
import { VERDICT_TONE, wishTitle } from "@/lib/wishlist";
import { Tag } from "@/ui/forms";
import { Button, Centered, InfoBox, Photo, Screen, Segmented, Skeleton } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Lista de desejos: peças que o usuário pensa em comprar, cada uma com o
// parecer do app. As mais bem avaliadas aparecem primeiro.

const order = (wish: Wish) => (wish.status === "READY" ? (wish.fit?.score ?? 0) : 1000);

export default function Wishlist() {
  const wishes = useWishes();
  const [tab, setTab] = useState<"WANT" | "BOUGHT">("WANT");
  const all = wishes.data ?? [];
  const bought = all.filter((w) => w.purchased_at !== null);
  const wanted = all.filter((w) => w.purchased_at === null).sort((a, b) => order(b) - order(a));
  const shown = tab === "WANT" ? wanted : bought;
  const urls = useSignedUrls(all.map((w) => w.image_path));
  const full = wanted.length >= WISH_LIMITS.items;
  const add = () => router.push("/wishlist/new");

  if (wishes.isPending) {
    return (
      <Screen title="Lista de desejos" leading="back" onLeading={() => router.back()} scroll={false}>
        <View testID="wishlist-loading" accessibilityRole="progressbar" accessibilityLabel="Carregando sua lista" style={{ gap: 12 }}>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} style={{ height: 104, borderRadius: radius.card }} />
          ))}
        </View>
      </Screen>
    );
  }
  if (wishes.isError && wishes.data === undefined) {
    return (
      <Screen title="Lista de desejos" leading="back" onLeading={() => router.back()} scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>Não foi possível carregar sua lista.</Text>
          <Button label="Tentar de novo" onPress={() => wishes.refetch()} style={{ alignSelf: "stretch" }} />
        </Centered>
      </Screen>
    );
  }

  if (all.length === 0) {
    return (
      <Screen
        title="Lista de desejos"
        leading="back"
        onLeading={() => router.back()}
        footer={<Button testID="wish-add-first" label="Adicionar a primeira peça" onPress={add} />}
      >
        <Text style={[typography.headingSm, { color: color.text.primary }]}>Antes de comprar, veja se faz sentido</Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          Guarde aqui as peças que você está pensando em comprar. Para cada uma, o Vestory mostra:
        </Text>
        <View style={{ gap: 10 }}>
          {[
            "Se ela combina com o estilo que você quer ter",
            "Com quantas peças do seu guarda-roupa ela funciona",
            "Combinações prontas com o que você já tem",
            "Onde encontrar à venda",
          ].map((line) => (
            <View key={line} style={{ flexDirection: "row", gap: 10 }}>
              <Text style={[typography.bodyLg, { color: color.brand.primary }]}>✓</Text>
              <Text style={[typography.bodyLg, { color: color.text.primary, flex: 1 }]}>{line}</Text>
            </View>
          ))}
        </View>
        <InfoBox>Você pode enviar uma foto ou print, descrever a peça ou colar o link da loja.</InfoBox>
      </Screen>
    );
  }

  return (
    <Screen
      title="Lista de desejos"
      leading="back"
      onLeading={() => router.back()}
      footer={<Button testID="wish-add" label="Adicionar peça" disabled={full} onPress={add} />}
    >
      {bought.length > 0 && (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "WANT", label: `Quero comprar (${wanted.length})` },
            { value: "BOUGHT", label: `Já comprei (${bought.length})` },
          ]}
        />
      )}
      {shown.length === 0 && (
        <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center", paddingVertical: 24 }]}>Nenhuma peça por aqui.</Text>
      )}
      {shown.map((wish) => (
        <WishCard key={wish.id} wish={wish} url={wish.image_path ? urls[wish.image_path] : undefined} />
      ))}
      {full && tab === "WANT" && (
        <InfoBox tone="warning">Sua lista chegou ao limite de {WISH_LIMITS.items} peças. Remova uma para adicionar outra.</InfoBox>
      )}
    </Screen>
  );
}

function WishCard({ wish, url }: { wish: Wish; url?: string }) {
  const analyzing = isAnalyzing(wish);
  const failed = !analyzing && wish.status !== "READY";
  const { fit, attributes } = wish;
  return (
    <Pressable
      testID={`wish-${analyzing ? "PROCESSING" : failed ? "FAILED" : "READY"}`}
      accessibilityRole="button"
      accessibilityLabel={`${wishTitle(wish)}${wish.verdict && !failed ? `, ${WISH_VERDICT_LABELS[wish.verdict]}` : ""}`}
      onPress={() => router.push(`/wishlist/${wish.id}`)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
    >
      {wish.image_path ? (
        <Photo uri={url} style={styles.thumb} />
      ) : (
        <View style={[styles.thumb, { backgroundColor: attributes?.colorPrimary.hex ?? color.surface.placeholder, borderWidth: 1, borderColor: color.border.default }]} />
      )}
      <View style={{ flex: 1, gap: 6 }}>
        <Text numberOfLines={2} style={[typography.titleSection, { color: color.text.primary, fontSize: 16 }]}>
          {wishTitle(wish)}
        </Text>
        {analyzing ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActivityIndicator size="small" color={color.brand.primary} />
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>Analisando a peça...</Text>
          </View>
        ) : failed ? (
          <Tag tone="warning" label="Não analisada" />
        ) : (
          <>
            {attributes && (
              <Text numberOfLines={1} style={[typography.bodySm, { color: color.text.secondary }]}>
                {subcategoryLabel(attributes.subcategory)} · {attributes.colorPrimary.name}
                {wish.page?.price ? ` · ${wish.page.price}` : ""}
              </Text>
            )}
            {wish.verdict && <Tag tone={VERDICT_TONE[wish.verdict]} label={WISH_VERDICT_LABELS[wish.verdict]} />}
            {fit && fit.pairTotal > 0 && (
              <Text style={[typography.bodySm, { color: color.text.secondary }]}>
                Combina com {fit.pairCount} de {fit.pairTotal} peças suas
              </Text>
            )}
          </>
        )}
      </View>
      <Text style={{ fontSize: 22, color: color.text.secondary }}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.background.surface,
  },
  thumb: { width: 72, height: 88, borderRadius: radius.tile },
});
