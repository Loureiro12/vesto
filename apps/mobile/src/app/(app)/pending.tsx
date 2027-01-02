import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { thumbnailOf, type WardrobeItemRow } from "@vesto/domain";
import { ApiError, useDeleteItem, useItems, useRestoreExample, useRetryItem, useSignedUrls } from "@/lib/api";
import { captureHref, leaveItems, leavePending, replaceHref } from "@/lib/resume-look";
import { Button, Photo, Screen } from "@/ui/kit";
import { color, radius, size, typography } from "@/ui/theme";

// Tela 15 (Pendências e falha): as peças fora de READY em três grupos. Primeiro
// as prontas para revisar, que dependem da pessoa; depois as que ainda estão
// sendo preparadas e as que falharam. Dentro do grupo, na ordem de envio.

const COPY: Record<string, { title: string; detail: string }> = {
  UPLOADING: { title: "Enviando foto", detail: "Preparando e enviando a imagem" },
  QUEUED: { title: "Na fila", detail: "Aguardando a vez" },
  PROCESSING: { title: "Processando", detail: "Preparando a foto e identificando a peça" },
};

/** O que a tela diz no topo: sempre sobre o primeiro grupo que aparece. */
function summary(ready: number, working: number, failed: number): { title: string; detail: string } {
  // As falhas ficam no fim da lista, às vezes fora da tela: o topo avisa que existem.
  const problem = failed === 0 ? "" : failed === 1 ? " Mais abaixo, 1 foto teve problema." : ` Mais abaixo, ${failed} fotos tiveram problema.`;
  if (ready > 0)
    return ready === 1
      ? { title: "1 peça pronta", detail: `Confira os dados e confirme para ela entrar no guarda-roupa.${problem}` }
      : { title: `${ready} peças prontas`, detail: `Confira os dados e confirme para elas entrarem no guarda-roupa.${problem}` };
  if (working > 0)
    return {
      title: working === 1 ? "Preparando 1 foto" : `Preparando ${working} fotos`,
      detail: `Leva alguns instantes. Enquanto isso, você pode cadastrar outras peças.${problem}`,
    };
  if (failed > 0)
    return {
      title: failed === 1 ? "1 foto com problema" : `${failed} fotos com problema`,
      detail: "Veja o que aconteceu e escolha como continuar.",
    };
  return { title: "Tudo em dia", detail: "Nenhuma pendência no momento." };
}

function GroupLabel({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={[typography.bodyMd, styles.group]}>
      {children}
    </Text>
  );
}

/** Ação de texto do cartão de falha: menor que o botão padrão, para as três caberem numa linha. */
function CardAction({ label, onPress, disabled, danger, testID }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, (pressed || disabled) && { opacity: 0.45 }]}
    >
      <Text style={[styles.actionLabel, { color: danger ? color.feedback.error : color.brand.primary }]}>{label}</Text>
    </Pressable>
  );
}

export default function Pending() {
  const items = useItems();
  const deleteItem = useDeleteItem();
  const pending = (items.data ?? []).filter((i) => i.status !== "READY");
  // A mesma ordem da fila da revisão, que abre a próxima peça depois de cada confirmação.
  const ready = pending.filter((i) => i.status === "REVIEW_REQUIRED");
  const failed = pending.filter((i) => i.status === "FAILED");
  const working = pending.filter((i) => i.status !== "REVIEW_REQUIRED" && i.status !== "FAILED");
  const { title, detail } = summary(ready.length, working.length, failed.length);
  const urls = useSignedUrls(pending.map(thumbnailOf));
  const hadPending = useRef(false);

  // Quando a última pendência é resolvida, não há mais o que mostrar aqui.
  useEffect(() => {
    if (pending.length > 0) hadPending.current = true;
    else if (hadPending.current && items.isSuccess) leaveItems();
  }, [pending.length, items.isSuccess]);

  const retryItem = useRetryItem();
  const restore = useRestoreExample();
  const busy = deleteItem.isPending || restore.isPending || retryItem.isPending;

  // Refaz o processamento com a foto já enviada. Se a nova tentativa falhar no
  // servidor, o cartão volta a mostrar o motivo; aqui só avisamos o que o
  // cartão não mostra (sem rede, limite do mês).
  const retry = (item: WardrobeItemRow) =>
    retryItem.mutate(item, {
      onError: (error) => {
        if (error instanceof ApiError) Alert.alert("Não deu para tentar de novo", error.message);
      },
    });

  // Só quando a foto nem chegou a ser enviada: não há o que reprocessar.
  const retake = (item: WardrobeItemRow) =>
    item.catalog_id
      ? router.replace(replaceHref(item.id))
      : deleteItem.mutate(item, { onSuccess: () => router.replace(captureHref()) });

  // Peça marcada na lista de básicas: sem a foto nova, volta a foto de exemplo.
  const discard = (item: WardrobeItemRow) =>
    item.catalog_id
      ? Alert.alert("Descartar esta foto?", "A peça continua no guarda-roupa, com a foto de exemplo.", [
          { text: "Cancelar", style: "cancel" },
          { text: "Descartar", style: "destructive", onPress: () => restore.mutate(item) },
        ])
      : Alert.alert("Descartar esta foto?", "A peça não será cadastrada.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => deleteItem.mutate(item) },
    ]);

  const review = (item: WardrobeItemRow) => router.push(`/review/${item.id}`);
  const thumb = (item: WardrobeItemRow, style?: StyleProp<ViewStyle>) => (
    <Photo fit="contain" uri={urls[thumbnailOf(item) ?? ""]} style={[styles.thumb, style]} />
  );
  const addMore = () => router.replace(captureHref());
  const first = ready[0];

  return (
    <Screen
      centeredTitle
      title="Pendências"
      leading="back"
      onLeading={leavePending}
      footer={
        first ? (
          <>
            <Button testID="review-all" label={ready.length === 1 ? "Revisar a peça pronta" : `Revisar as ${ready.length} peças`} onPress={() => review(first)} />
            <Button variant="text" testID="add-more" label="Cadastrar mais peças" onPress={addMore} />
          </>
        ) : (
          <Button testID="add-more" label="Cadastrar mais peças" onPress={addMore} />
        )
      }
    >
      {!items.isPending && (
        <View style={{ gap: 6 }}>
          <Text testID="pending-title" accessibilityRole="header" accessibilityLiveRegion="polite" style={[typography.headingXl, { color: color.text.primary }]}>
            {title}
          </Text>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{detail}</Text>
        </View>
      )}

      {ready.map((item) => (
        <Pressable
          key={item.id}
          testID="pending-review"
          accessibilityRole="button"
          accessibilityLabel={item.name ? `Revisar ${item.name}` : "Revisar peça sem nome"}
          onPress={() => review(item)}
          style={({ pressed }) => [styles.line, styles.ready, pressed && { opacity: 0.85 }]}
        >
          {thumb(item, styles.thumbReady)}
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={2} style={[typography.titleSection, { color: color.text.primary }]}>
              {item.name ?? "Peça nova"}
            </Text>
            <Text style={[typography.bodySm, { color: color.text.secondary }]}>{item.name ? "Falta você confirmar" : "Faltam os dados da peça"}</Text>
          </View>
          {/* O cartão inteiro é o botão; a etiqueta só deixa claro que dá para tocar. */}
          <View style={styles.pill}>
            <Text style={styles.pillLabel}>Revisar</Text>
          </View>
        </Pressable>
      ))}

      {working.length > 0 && ready.length > 0 && <GroupLabel>Ainda preparando</GroupLabel>}
      {working.map((item) => {
        const copy = COPY[item.status] ?? COPY.PROCESSING!;
        return (
          <View key={item.id} testID="pending-working" style={styles.line} accessibilityLabel={`${copy.title}. ${copy.detail}`}>
            {thumb(item)}
            <View style={{ flex: 1 }}>
              <Text style={[typography.titleSection, { color: color.text.primary }]}>{copy.title}</Text>
              <Text style={[typography.bodySm, { color: color.text.secondary }]}>{copy.detail}</Text>
            </View>
            {item.status !== "QUEUED" && <ActivityIndicator color={color.brand.primary} />}
          </View>
        );
      })}

      {failed.length > 0 && failed.length < pending.length && <GroupLabel>{failed.length === 1 ? "Foto com problema" : "Fotos com problema"}</GroupLabel>}
      {failed.map((item) => (
        <View key={item.id} testID="pending-failed" style={styles.failed}>
          <View style={styles.failedHeader}>
            {thumb(item)}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[typography.titleSection, { color: color.feedback.error }]}>Esta foto não deu certo</Text>
              {item.failure_reason ? <Text style={[typography.bodySm, { color: color.text.secondary }]}>{item.failure_reason}</Text> : null}
            </View>
          </View>
          {/* As ações ficam na largura toda do cartão, abaixo do texto, e quebram de linha se não couberem. */}
          <View style={styles.failedActions}>
            {item.original_path ? (
              <CardAction testID="pending-retry" label="Tentar de novo" disabled={busy} onPress={() => retry(item)} />
            ) : (
              <CardAction testID="pending-retake" label="Enviar outra foto" disabled={busy} onPress={() => retake(item)} />
            )}
            <CardAction label="Preencher à mão" disabled={busy} onPress={() => review(item)} />
            <CardAction testID="pending-discard" label="Descartar" danger disabled={busy} onPress={() => discard(item)} />
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { minHeight: 80, flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default },
  ready: { backgroundColor: color.background.surface },
  group: { marginTop: 8, color: color.text.tertiary, fontFamily: typography.button.fontFamily },
  pill: { paddingHorizontal: 15, paddingVertical: 11, borderRadius: 14, backgroundColor: color.surface.selected },
  pillLabel: { ...typography.button, fontSize: 14, color: color.text.onSelected },
  failed: { gap: 4, paddingTop: 12, paddingHorizontal: 12, paddingBottom: 2, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default },
  failedHeader: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  failedActions: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 0 },
  action: { minHeight: size.touchMin, justifyContent: "center" },
  actionLabel: { ...typography.button, fontSize: 14 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default },
  thumbReady: { width: 72, height: 72, borderRadius: 14 },
});
