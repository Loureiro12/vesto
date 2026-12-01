import { router } from "expo-router";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useDeleteTryonData, usePreviewUsage, useSignedUrls, useTryonProfile } from "@/lib/api";
import { Button, Card, InfoBox, Photo, Row, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Tela 32 (Medidas e foto), só a parte da foto do provador.

export default function TryonManage() {
  const profile = useTryonProfile();
  const usage = usePreviewUsage();
  const remove = useDeleteTryonData();
  const path = profile.data?.photo_path;
  const urls = useSignedUrls([path], profile.data?.updated_at);

  const confirmDelete = () =>
    Alert.alert("Apagar foto e prévias?", "A sua foto e todas as prévias geradas são apagadas. Os looks continuam salvos.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Apagar", style: "destructive", onPress: () => remove.mutate(undefined, { onSuccess: () => router.back() }) },
    ]);

  return (
    <Screen
      title="Foto do provador"
      leading="back"
      onLeading={() => router.back()}
      footer={
        path ? (
          <>
            {remove.isError && <InfoBox tone="error">{remove.error.message}</InfoBox>}
            <Button variant="secondary" testID="tryon-replace" label="Trocar foto" onPress={() => router.push("/tryon/photo")} disabled={remove.isPending} />
            <Button variant="danger" testID="tryon-delete" label="Apagar foto e todas as prévias" onPress={confirmDelete} loading={remove.isPending} />
          </>
        ) : (
          <Button label="Enviar foto" onPress={() => router.push("/tryon/photo")} />
        )
      }
    >
      {path ? (
        <>
          <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
            <Photo fit="contain" uri={urls[path]} label="Sua foto do provador" style={styles.thumb} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text testID="tryon-photo-status" style={[typography.titleSection, { color: color.text.primary }]}>Foto enviada</Text>
              <Text style={[typography.bodySm, { color: color.text.secondary }]}>Privada. Usada só para gerar as suas prévias.</Text>
            </View>
          </View>
          <Card>
            <Row last label="Prévias neste mês" value={usage.data ? `${usage.data.used} de ${usage.data.limit}` : "…"} />
          </Card>
        </>
      ) : (
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          {profile.isPending ? "Carregando…" : "Você ainda não enviou uma foto. Com ela, dá para ver cada look em você antes de vestir."}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 96, height: 128, borderRadius: 14 },
});
