import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSignedUrls } from "@/lib/api";
import { closeCelebration, useCelebration } from "@/lib/review";
import { Button, Photo } from "./kit";
import { CheckIcon, pw, pwText } from "./paywall";
import { color } from "./theme";

/**
 * Comemoração do look escolhido (lib/review.ts). Não fala em nota nem pergunta
 * nada: as lojas proíbem. O cartão de avaliação vem depois de "Continuar".
 */
export function LookCelebration() {
  const { look, visible } = useCelebration();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const urls = useSignedUrls([look?.upper, look?.lower, look?.feet]);
  if (!look) return null;
  const piece = (path: string | undefined, style: object) => path && <Photo loader fit="contain" uri={urls[path]} style={[styles.piece, style]} />;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => closeCelebration(false)}>
      <Pressable style={styles.scrim} onPress={() => closeCelebration(false)} accessibilityLabel="Fechar" />
      <View testID="look-celebration" style={[styles.sheet, { maxHeight: height - insets.top - 8 }]}>
        <View style={styles.handle} />
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <View accessible accessibilityRole="image" accessibilityLabel={`Peças do look ${look.name}`} style={[styles.board, !look.cutouts && styles.boardLight, { height: Math.min(268, Math.round(height * 0.32)) }]}>
            {look.cutouts && <View style={styles.glow} />}
            <View style={{ flex: 1.25, gap: 8 }}>
              {piece(look.upper, { flex: 1 })}
              {piece(look.feet, { height: "26%" })}
            </View>
            {look.lower && <View style={{ flex: 1 }}>{piece(look.lower, { flex: 1 })}</View>}
          </View>
          <View style={styles.label}>
            <CheckIcon size={18} />
            <Text testID="celebration-count" style={pwText.label}>{`Seu ${look.worn}º look usado`}</Text>
          </View>
          <Text accessibilityRole="header" style={[pwText.titleMd, { fontSize: 30, lineHeight: 34 }]}>{"Look definido.\nÉ só vestir."}</Text>
          <Text style={[pwText.body, { marginTop: 10 }]}>
            <Text style={{ fontFamily: pwText.itemStrong.fontFamily }}>{look.name}</Text> já está nos seus looks usados. É por eles que o app mostra a sua evolução.
          </Text>
          <Button testID="celebration-continue" label="Continuar" onPress={() => closeCelebration(true)} style={{ minHeight: 56, borderRadius: pw.radiusButton, marginTop: 24 }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, marginBottom: -30, backgroundColor: color.overlay.scrim },
  sheet: { backgroundColor: pw.ivory, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 10 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: pw.sand },
  content: { paddingHorizontal: 24, paddingTop: 20 },
  board: { flexDirection: "row", gap: 10, paddingVertical: 18, paddingHorizontal: 28, borderRadius: 22, backgroundColor: pw.forest, overflow: "hidden" },
  // Peça sem recorte vem com o fundo da foto, que destoa no verde: usa o mesmo fundo claro dos looks.
  boardLight: { backgroundColor: color.surface.track },
  glow: { position: "absolute", alignSelf: "center", left: "18%", right: "18%", aspectRatio: 1, borderRadius: 999, backgroundColor: "#455B4A" },
  piece: { backgroundColor: "transparent", borderRadius: 12 },
  label: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 22, marginBottom: 8 },
});
