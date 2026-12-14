import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { thumbnailOf, type WardrobeItemRow } from "@vesto/domain";
import { useDeleteItem, useItems, useSignedUrls } from "@/lib/api";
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

  const retake = (item: WardrobeItemRow) =>
    deleteItem.mutate(item, { onSuccess: () => router.replace("/capture") });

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
            <View key={item.id} testID="pending-failed" style={[styles.line, styles.failed]}>
              {thumb}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[typography.titleSection, { color: color.feedback.error }]}>Não conseguimos processar</Text>
                <Text style={[typography.bodySm, { color: color.text.secondary }]}>{item.failure_reason}</Text>
                <View style={{ flexDirection: "row", gap: 20 }}>
                  <Button variant="text" label="Tentar de novo" onPress={() => retake(item)} />
                  <Button variant="text" label="Preencher à mão" onPress={() => router.push(`/review/${item.id}`)} />
                </View>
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
  failed: { borderColor: color.feedback.error, alignItems: "flex-start" },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default },
});
