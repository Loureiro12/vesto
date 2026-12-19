import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  CATEGORY_LABELS,
  CLIMATE_LABELS,
  DISMISS_REASONS,
  DISMISS_REASON_LABELS,
  STYLE_LABELS,
  occasionTitle,
  OUTFIT_TYPES,
  OUTFIT_TYPE_LABELS,
  cutoutOf,
  PERIOD_LABELS,
  type DismissReason,
  type OutfitType,
} from "@vesto/domain";
import {
  ApiError,
  isStale,
  useCategories,
  useCreateCategory,
  useDismissLook,
  useSetLookCategories,
  useGenerateTryon,
  useGeneration,
  useItems,
  useLatestPreview,
  useLooks,
  usePreviewUsage,
  useSetAvailability,
  useSignedUrls,
  useTryonProfile,
  useUpdateLook,
  type SavedGeneration,
  type SavedLook,
} from "@/lib/api";
import { Checkbox, Sheet, Tag } from "@/ui/forms";
import { Button, Card, Centered, Chip, InfoBox, Photo, Row, Screen, Segmented } from "@/ui/kit";
import { ReportContent } from "@/ui/report";
import { PLAN_LIMITS } from "@vesto/domain";
import { UpgradeHint } from "@/ui/upgrade";
import { color, radius, typography } from "@/ui/theme";

// Telas 20 (Look), 31 (Look em você) e 23 (Look sem peças). O conteúdo vem do que a função
// gravou no banco, então a tela também abre um look antigo.

export default function Look() {
  const { id, look, view, autogen } = useLocalSearchParams<{ id: string; look?: string; view?: string; autogen?: string }>();
  const generation = useGeneration(id);

  if (generation.isPending) {
    return (
      <Screen leading="back" onLeading={() => (router.canGoBack() ? router.back() : router.replace("/looks"))}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (generation.isError) {
    return (
      <Screen leading="back" onLeading={() => (router.canGoBack() ? router.back() : router.replace("/looks"))} scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>Não foi possível abrir este look.</Text>
          <Button label="Tentar de novo" onPress={() => generation.refetch()} style={{ alignSelf: "stretch" }} />
        </Centered>
      </Screen>
    );
  }
  const data = generation.data;
  const { request } = data;
  // Com clima automático o pedido leva a temperatura; sem ele, só a faixa.
  const weather = request.temperatureC === undefined ? CLIMATE_LABELS[request.climate] : `${Math.round(request.temperatureC)}°`;
  const context = `${occasionTitle(request, 18)} · ${PERIOD_LABELS[request.period]} · ${weather}`;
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
  const [sheet, setSheet] = useState<"categorize" | "dismiss" | null>(null);
  const categories = useCategories();
  const look = looks.find((l) => l.type === selected) ?? looks[0]!;
  const items = useItems();
  const update = useUpdateLook(data.id);

  const pieces = [...look.look_items]
    .sort((a, b) => a.position - b.position)
    .map((li) => ({ ...li, item: items.data?.find((i) => i.id === li.item_id) }));
  const urls = useSignedUrls(pieces.map((p) => cutoutOf(p.item)));
  const [hero, ...rest] = pieces;

  const tile = (piece: (typeof pieces)[number], big: boolean) => (
    <View key={piece.item_id} testID={`look-item-${piece.slot}`} style={[styles.piece, big && { flex: 1 }]}>
      <Photo
        loader={Boolean(cutoutOf(piece.item))}
        uri={urls[cutoutOf(piece.item) ?? ""]}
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
      onLeading={() => (router.canGoBack() ? router.back() : router.replace("/looks"))}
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
            <Text style={{ fontSize: 24, color: look.favorited ? color.feedback.error : color.text.primary }}>{look.favorited ? "♥\uFE0E" : "♡\uFE0E"}</Text>
          </Pressable>
          <Pressable
            testID="dismiss-look"
            accessibilityRole="button"
            accessibilityLabel="Descartar look"
            onPress={() => setSheet("dismiss")}
            style={styles.iconButton}
          >
            <Text style={{ fontSize: 20, color: color.feedback.error }}>✕</Text>
          </Pressable>
          <Button
            testID="wear-look"
            label={look.worn_at ? "Marcado como usado" : "Vou usar este"}
            disabled={Boolean(look.worn_at)}
            loading={update.isPending}
            style={{ flex: 1 }}
            onPress={() => update.mutate({ id: look.id, patch: { worn_at: new Date().toISOString() } }, { onSuccess: () => router.replace("/looks") })}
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
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          {look.look_category_links.map((link) => {
            const name = categories.data?.find((c) => c.id === link.category_id)?.name;
            return name ? <Tag key={link.category_id} label={name} /> : null;
          })}
          <Pressable testID="categorize-look" accessibilityRole="button" hitSlop={10} onPress={() => setSheet("categorize")}>
            <Text style={[typography.bodySm, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>+ Categorizar</Text>
          </Pressable>
          <View style={{ flex: 1 }} />
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Salvo em Looks</Text>
        </View>
      </View>
      {(data.request.occasionText || data.request.style) && (
        <Text testID="look-request" style={[typography.bodySm, { color: color.text.secondary }]}>
          Seu pedido: {[data.request.occasionText && `“${data.request.occasionText}”`, data.request.style && STYLE_LABELS[data.request.style]].filter(Boolean).join(" · ")}
        </Text>
      )}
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
      <ReportContent target="LOOK" targetId={look.id} label="Denunciar esta sugestão" />
      <CategorizeSheet key={`c-${look.id}-${sheet}`} visible={sheet === "categorize"} look={look} generationId={data.id} onClose={() => setSheet(null)} />
      <DismissSheet key={`d-${look.id}-${sheet}`} visible={sheet === "dismiss"} look={look} generationId={data.id} onClose={() => setSheet(null)} />
    </Screen>
  );
}

/** Tela 21: um look pode estar em várias categorias, que são do usuário. */
function CategorizeSheet({ visible, look, generationId, onClose }: { visible: boolean; look: SavedLook; generationId: string; onClose: () => void }) {
  const categories = useCategories();
  const all = useLooks();
  const create = useCreateCategory();
  const save = useSetLookCategories(generationId);
  const [selected, setSelected] = useState<string[]>(look.look_category_links.map((l) => l.category_id));
  const [name, setName] = useState("");
  const countOf = (id: string) =>
    (all.data ?? []).filter((l) => !l.dismissed_at && l.look_category_links.some((link) => link.category_id === id)).length;
  const toggle = (id: string) => setSelected((list) => (list.includes(id) ? list.filter((c) => c !== id) : [...list, id]));
  const add = () =>
    create.mutate(name, {
      onSuccess: (category) => {
        setSelected((list) => [...list, category.id]);
        setName("");
      },
    });

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.headingSm, { color: color.text.primary }]}>Categorizar look</Text>
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>{look.name} · pode estar em mais de uma</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar sem salvar" hitSlop={12} onPress={onClose}>
          <Text style={{ fontSize: 28, color: color.text.primary }}>×</Text>
        </Pressable>
      </View>
      <Card>
        {(categories.data ?? []).map((category) => {
          const count = countOf(category.id);
          const checked = selected.includes(category.id);
          return (
            <Pressable
              key={category.id}
              testID={`categorize-${category.name}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() => toggle(category.id)}
              style={styles.categoryRow}
            >
              <Text style={[typography.bodyLg, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>{category.name}</Text>
              <Text style={[typography.bodySm, { color: color.text.secondary, flex: 1 }]}>
                {count === 0 ? "vazia" : count === 1 ? "1 look" : `${count} looks`}
              </Text>
              <Checkbox checked={checked} />
            </Pressable>
          );
        })}
        <View style={{ flexDirection: "row", gap: 8, paddingVertical: 10 }}>
          <TextInput
            testID="category-name"
            accessibilityLabel="Nova categoria"
            value={name}
            onChangeText={setName}
            placeholder="Nova categoria"
            placeholderTextColor={color.text.secondary}
            maxLength={24}
            style={[typography.bodyLg, styles.categoryInput]}
          />
          <Button variant="secondary" testID="category-create" label="Criar" onPress={add} loading={create.isPending} disabled={name.trim().length === 0} style={{ minHeight: 48 }} />
        </View>
      </Card>
      {create.isError && <InfoBox tone="error">{create.error.message}</InfoBox>}
      {save.isError && <InfoBox tone="error">{save.error.message}</InfoBox>}
      <Button testID="categorize-save" label="Salvar" loading={save.isPending} onPress={() => save.mutate({ lookId: look.id, categoryIds: selected }, { onSuccess: onClose })} />
    </Sheet>
  );
}

/** Tela 22: descartar não apaga, e o motivo alimenta as próximas sugestões. */
function DismissSheet({ visible, look, generationId, onClose }: { visible: boolean; look: SavedLook; generationId: string; onClose: () => void }) {
  const dismiss = useDismissLook(generationId);
  const [reasons, setReasons] = useState<DismissReason[]>([]);
  const toggle = (reason: DismissReason) => setReasons((list) => (list.includes(reason) ? list.filter((r) => r !== reason) : [...list, reason]));
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={[typography.headingSm, { color: color.text.primary }]}>Descartar este look?</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Ele sai da sua lista e vai para Descartados, de onde você pode restaurar quando quiser.
      </Text>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 15 }]}>
        O que não funcionou? <Text style={{ fontFamily: typography.bodyLg.fontFamily, color: color.text.secondary }}>(opcional)</Text>
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {DISMISS_REASONS.map((reason) => (
          <Chip key={reason} testID={`reason-${reason}`} label={DISMISS_REASON_LABELS[reason]} selected={reasons.includes(reason)} onPress={() => toggle(reason)} />
        ))}
      </View>
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>Usamos o motivo para acertar mais nas próximas sugestões.</Text>
      {dismiss.isError && <InfoBox tone="error">{dismiss.error.message}</InfoBox>}
      <Button
        testID="dismiss-confirm"
        label="Descartar look"
        loading={dismiss.isPending}
        style={{ backgroundColor: color.feedback.error }}
        onPress={() =>
          dismiss.mutate(
            { id: look.id, reasons },
            {
              onSuccess: () => {
                onClose();
                router.replace("/looks");
              },
            },
          )
        }
      />
      <Button variant="text" label="Manter o look" onPress={onClose} disabled={dismiss.isPending} />
    </Sheet>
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
          <Photo loader fit="contain" uri={urls[ready.image_path!]} label={`Prévia de ${look.name} em você`} style={styles.tryonImage} />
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
      {(limitReached || usage.data?.allowed === false) && (
        <UpgradeHint credits testID="tryon-upgrade">
          {usage.data?.plan === "PREMIUM"
            ? "Você usou as prévias incluídas neste mês. Com créditos, dá para continuar."
            : `O Premium inclui ${PLAN_LIMITS.PREMIUM.previewsPerMonth} prévias por mês. Também dá para comprar créditos avulsos.`}
        </UpgradeHint>
      )}
      {!working && (
        <Button
          testID="tryon-generate"
          variant={ready ? "secondary" : "primary"}
          label={ready ? "Gerar de novo" : failure ? "Tentar de novo" : "Gerar prévia"}
          disabled={usage.data?.allowed === false}
          onPress={() => generate.mutate()}
        />
      )}
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        Simulação aproximada: mostra cores e proporções, mas não garante tamanho nem caimento.
        {remaining !== null
          ? ` Prévias incluídas no seu plano: ${remaining} ${usage.data!.plan === "PREMIUM" ? "neste mês" : "para experimentar"}${usage.data!.credits > 0 ? `, mais ${usage.data!.credits} em créditos` : ""}.`
          : ""}
      </Text>
      {ready && <ReportContent key={ready.id} target="TRYON_PREVIEW" targetId={ready.id} label="Denunciar esta prévia" />}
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
      onLeading={() => (router.canGoBack() ? router.back() : router.replace("/looks"))}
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
  heroPhoto: { flex: 1, minHeight: 200, borderRadius: 12, backgroundColor: color.background.surface },
  smallPhoto: { height: 96, borderRadius: 12, backgroundColor: color.background.surface },
  tryonBox: { minHeight: 300, borderRadius: radius.cardLg, backgroundColor: color.surface.placeholder, alignItems: "center", justifyContent: "center" },
  tryonImage: { height: 396, borderRadius: radius.cardLg },
  aiBadge: { position: "absolute", top: 12, left: 12, backgroundColor: color.dark.background, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  categoryRow: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.default },
  categoryInput: { flex: 1, minHeight: 48, borderRadius: radius.input, borderWidth: 1, borderColor: color.border.input, backgroundColor: color.background.surface, paddingHorizontal: 14, color: color.text.primary },
  iconButton: { width: 56, height: 56, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
