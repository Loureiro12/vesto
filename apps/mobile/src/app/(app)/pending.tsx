import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { thumbnailOf, type WardrobeItemRow } from "@vesto/domain";
import { ApiError, useDeleteItem, useItems, useRetryItem, useSignedUrls } from "@/lib/api";
import { Button, Photo, Screen } from "@/ui/kit";
import { color, radius, typography } from "@/ui/theme";

// Tela 15 (Pendências e falha): uma linha por peça fora de READY, na ordem de envio.

const COPY: Record<string, { title: string; detail: string }> = {
  UPLOADING: { title: "Enviando foto", detail: "Preparando e enviando a imagem" },
  QUEUED: { title: "Na fila", detail: "Aguardando a vez" },
  PROCESSING: { title: "Processando", detail: "Preparando a foto e identificando a peça" },
};

export default function Pending() {
  const items = useItems();
  const deleteItem = useDeleteItem();
  const pending = (items.data ?? []).filter((i) => i.status !== "READY");
  const urls = useSignedUrls(pending.map(thumbnailOf));
  const hadPending = useRef(false);

  // Quando a última pendência é resolvida, não há mais o que mostrar aqui.
  useEffect(() => {
    if (pending.length > 0) hadPending.current = true;
    else if (hadPending.current && items.isSuccess) router.replace("/wardrobe");
  }, [pending.length, items.isSuccess]);

  const retryItem = useRetryItem();
  const busy = deleteItem.isPending || retryItem.isPending;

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
    deleteItem.mutate(item, { onSuccess: () => router.replace("/capture") });

  const discard = (item: WardrobeItemRow) =>
    Alert.alert("Excluir esta foto?", "A peça não será cadastrada.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => deleteItem.mutate(item) },
    ]);

  return (
    <Screen
      title="Pendências"
      leading="back"
      onLeading={() => router.replace("/wardrobe")}
      footer={<Button variant="secondary" testID="add-more" label="Cadastrar mais peças" onPress={() => router.replace("/capture")} />}
    >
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
                <Pressable
                  testID="pending-discard"
                  accessibilityRole="button"
                  accessibilityLabel="Excluir esta foto"
                  disabled={busy}
                  hitSlop={8}
                  onPress={() => discard(item)}
                  style={({ pressed }) => [styles.discard, (pressed || busy) && { opacity: 0.45 }]}
                >
                  <Text style={styles.discardMark}>×</Text>
                </Pressable>
              </View>
              {/* As ações ficam na largura toda do cartão, abaixo do texto, e quebram de linha se não couberem. */}
              <View style={styles.failedActions}>
                {item.original_path ? (
                  <Button variant="text" testID="pending-retry" label="Tentar de novo" style={styles.action} disabled={busy} onPress={() => retry(item)} />
                ) : (
                  <Button variant="text" testID="pending-retake" label="Enviar outra foto" style={styles.action} disabled={busy} onPress={() => retake(item)} />
                )}
                <Button variant="text" label="Preencher à mão" style={styles.action} disabled={busy} onPress={() => router.push(`/review/${item.id}`)} />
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
  failedActions: { flexDirection: "row", flexWrap: "wrap", columnGap: 24, rowGap: 0 },
  discard: { width: 32, height: 32, marginTop: -4, marginRight: -4, alignItems: "center", justifyContent: "center" },
  discardMark: { fontSize: 24, lineHeight: 26, color: color.text.secondary },
  action: { paddingHorizontal: 0 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default },
});
