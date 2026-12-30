import { Pressable, StyleSheet, Text } from "react-native";
import Svg, { Path } from "react-native-svg";
import { fontFamily } from "@vesto/design-tokens";
import { color } from "./theme";

// Peças comuns às telas de assinatura (oferta do primeiro acesso, limite atingido e planos): as
// cores e os estilos de texto da especificação delas, que diferem um pouco
// dos do resto do app (cartões mais retos, título em Space Grotesk 700).

export const pw = {
  forest: color.brand.primary,
  charcoal: color.text.primary,
  muted: color.text.tertiary,
  sand: color.brand.accent,
  ivory: color.background.primary,
  white: color.background.surface,
  cardBorder: "#E2DED2",
  divider: "#ECE8DD",
  selectedBg: "#E4EADF",
  radioOff: "#8A9189",
  onForestSoft: "#E4E1D6",
  radiusCard: 18,
  radiusButton: 16,
} as const;

export const pwText = StyleSheet.create({
  label: { fontFamily: fontFamily.body.semibold, fontSize: 13, letterSpacing: 1.2, textTransform: "uppercase", color: pw.forest },
  titleLg: { fontFamily: fontFamily.heading.bold, fontSize: 34, lineHeight: 37, letterSpacing: -1, color: pw.charcoal },
  titleMd: { fontFamily: fontFamily.heading.bold, fontSize: 28, lineHeight: 31, letterSpacing: -0.8, color: pw.charcoal },
  number: { fontFamily: fontFamily.heading.bold, fontSize: 40, lineHeight: 42, letterSpacing: -1 },
  price: { fontFamily: fontFamily.heading.bold, fontSize: 22, lineHeight: 26, letterSpacing: -0.5, color: pw.charcoal },
  body: { fontFamily: fontFamily.body.regular, fontSize: 16, lineHeight: 23, color: pw.muted },
  item: { fontFamily: fontFamily.body.regular, fontSize: 15, lineHeight: 20, color: pw.charcoal },
  itemStrong: { fontFamily: fontFamily.body.semibold, fontSize: 15, lineHeight: 20, color: pw.charcoal },
  support: { fontFamily: fontFamily.body.regular, fontSize: 13, lineHeight: 18, color: pw.muted },
  supportStrong: { fontFamily: fontFamily.body.semibold, fontSize: 13, lineHeight: 18, color: pw.forest },
  button: { fontFamily: fontFamily.body.semibold, fontSize: 16, color: pw.white },
});

export function CheckIcon({ size = 20, stroke = pw.forest }: { size?: number; stroke?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <Path d="M4 10.5l4 4 8-9" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ChevronLeftIcon({ size = 24, stroke = pw.charcoal }: { size?: number; stroke?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M15 5l-7 7 7 7" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Links pequenos da base: restaurar, termos e privacidade. */
export function FooterLink({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="link" hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }} onPress={onPress} style={{ minHeight: 28, justifyContent: "center" }}>
      <Text style={[pwText.support, { textDecorationLine: "underline" }]}>{label}</Text>
    </Pressable>
  );
}
