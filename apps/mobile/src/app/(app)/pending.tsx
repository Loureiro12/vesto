import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { thumbnailOf, type WardrobeItemRow } from "@vesto/domain";
import { ApiError, useDeleteItem, useItems, useRestoreExample, useRetryItem, useSignedUrls } from "@/lib/api";
import { captureHref, leaveItems, leavePending, replaceHref } from "@/lib/resume-look";
import { Button, Photo, Screen } from "@/ui/kit";
import { Tip } from "@/ui/first-steps";
import { color, radius, size, typography } from "@/ui/theme";

// Tela 15 (Pendências e falha): uma linha por peça fora de READY, na ordem de envio.

const COPY: Record<string, { title: string; detail: string }> = {
  UPLOADING: { title: "Enviando foto", detail: "Preparando e enviando a imagem" },
  QUEUED: { title: "Na fila", detail: "Aguardando a vez" },
  PROCESSING: { title: "Processando", detail: "Preparando a foto e identificando a peça" },
};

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

  return (
    <Screen
      title="Pendências"
      leading="back"
      onLeading={leavePending}
      footer={<Button variant="secondary" testID="add-more" label="Cadastrar mais peças" onPress={() => router.replace(captureHref())} />}
    >
      <Tip id="pending">
        Cada foto passa por aqui: o app prepara a imagem e identifica a peça. Quando aparecer “Pronta para revisão”, toque nela para conferir e confirmar.
      </Tip>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Você pode continuar cadastrando enquanto as fotos são processadas.
      </Text>
      {pending.length === 0 && (
        <Text style={[typography.bodyLg, { color: color.text.secondary, paddingVertical: 24, textAlign: "center" }]}>
          Nenhuma pendência no momento.
        </Text>
      )}
      {pending.map((item) => {
        const thumb = <Photo fit="contain" uri={urls[thumbnailOf(item) ?? ""]} style={styles.thumb} />;
        if (item.status === "REVIEW_REQUIRED") {
          return (
            <Pressable
              key={item.id}
              testID="pending-review"
              accessibilityRole="button"
              onPress={() => router.push(`/review/${item.id}`)}
              style={[styles.line, styles.review]}
            >
              {thumb}
              <View style={{ flex: 1 }}>
                <Text style={[typography.titleSection, { color: color.feedback.warningText }]}>Pronta para revisão</Text>
                <Text style={[typography.bodySm, { color: color.feedback.warningText }]}>
                  {item.name ? `${item.name} · confirme os atributos` : "Preencha os atributos"}
                </Text>
              </View>
              <Text style={{ fontSize: 22, color: color.feedback.warningText }}>›</Text>
            </Pressable>
          );
        }
        if (item.status === "FAILED") {
          return (
            <View key={item.id} testID="pending-failed" style={styles.failed}>
              <View style={styles.failedHeader}>
                {thumb}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[typography.titleSection, { color: color.feedback.error }]}>Não conseguimos processar</Text>
                  {item.failure_reason ? (
                    <Text style={[typography.bodySm, { color: color.text.secondary }]}>{item.failure_reason}</Text>
                  ) : null}
                </View>
              </View>
              {/* As ações ficam na largura toda do cartão, abaixo do texto, e quebram de linha se não couberem. */}
              <View style={styles.failedActions}>
                {item.original_path ? (
                  <CardAction testID="pending-retry" label="Tentar de novo" disabled={busy} onPress={() => retry(item)} />
                ) : (
                  <CardAction testID="pending-retake" label="Enviar outra foto" disabled={busy} onPress={() => retake(item)} />
                )}
                <CardAction label="Preencher à mão" disabled={busy} onPress={() => router.push(`/review/${item.id}`)} />
                <CardAction testID="pending-discard" label="Descartar" danger disabled={busy} onPress={() => discard(item)} />
              </View>
            </View>
          );
        }
        const copy = COPY[item.status] ?? COPY.PROCESSING!;
        return (
          <View key={item.id} testID="pending-working" style={styles.line} accessibilityLabel={`${copy.title}. ${copy.detail}`}>
            {thumb}
            <View style={{ flex: 1 }}>
              <Text style={[typography.titleSection, { color: color.text.primary }]}>{copy.title}</Text>
              <Text style={[typography.bodySm, { color: color.text.secondary }]}>{copy.detail}</Text>
            </View>
            {item.status !== "QUEUED" && <ActivityIndicator color={color.brand.primary} />}
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { minHeight: 80, flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface },
  review: { backgroundColor: color.feedback.warningBg, borderColor: color.feedback.warningBg },
  failed: { gap: 4, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: color.feedback.error, backgroundColor: color.background.surface },
  failedHeader: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  failedActions: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 0 },
  action: { minHeight: size.touchMin, justifyContent: "center" },
  actionLabel: { ...typography.button, fontSize: 14 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default },
});
