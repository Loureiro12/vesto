import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./kit";
import { color, radius, space, typography } from "./theme";

/** Faixa escura "Sem conexão", para o topo das telas de consulta. */
export function OfflineBanner() {
  return (
    <View accessibilityRole="alert" style={styles.banner}>
      <Text style={[typography.bodyMd, { color: color.dark.text, fontFamily: typography.button.fontFamily }]}>Sem conexão</Text>
      <Text style={[typography.bodySm, { color: color.dark.textMuted }]}>Mostrando o que já estava sincronizado.</Text>
    </View>
  );
}

/** Tela 11: aparece ao tentar cadastrar peça ou gerar look sem rede. */
export function OfflineScreen({ action, onRetry }: { action: string; onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: color.background.primary, paddingTop: insets.top + 12, paddingHorizontal: space.screenX }}>
      <View accessibilityRole="alert" style={styles.banner}>
        <Text style={[typography.bodyMd, { color: color.dark.text, fontFamily: typography.button.fontFamily }]}>Sem conexão</Text>
      </View>
      <View style={styles.icon}>
        <Text style={{ fontSize: 34, color: color.brand.primary }}>✦</Text>
      </View>
      <Text testID="offline-title" accessibilityRole="header" style={[typography.headingXl, { color: color.text.primary }]}>
        Para {action} é preciso estar conectado
      </Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary, marginTop: 10 }]}>
        Suas roupas, favoritos, histórico e perfil já sincronizados continuam disponíveis. Cadastro de peças e novas gerações voltam quando a conexão retornar.
      </Text>
      <View style={{ flex: 1 }} />
      <View style={{ gap: 8, paddingBottom: Math.max(insets.bottom, space.screenBottom) }}>
        <Button testID="offline-retry" label="Tentar de novo" onPress={onRetry} />
        <Button variant="secondary" label="Ver meu guarda-roupa" onPress={() => router.replace("/wardrobe")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: color.dark.background, borderRadius: radius.input, paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  icon: { width: 96, height: 96, borderRadius: radius.cardLg, backgroundColor: color.surface.track, alignItems: "center", justifyContent: "center", marginTop: 56, marginBottom: 28 },
});
