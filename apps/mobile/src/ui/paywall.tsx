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

const ICONS = {
  unlock: "M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2",
  hanger: "M9.8 7.2a2.2 2.2 0 1 1 3.2 2c-.7.4-1 .8-1 1.6M12 10.8l9 6c.8.6.4 1.7-.6 1.7H3.6c-1 0-1.4-1.1-.6-1.7z",
  calendar: "M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7",
  close: "M5 5l14 14M19 5L5 19",
  coins: "M9 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M14.5 7.2a5 5 0 0 1 0 9.6",
  chevron: "M9 5l7 7-7 7",
} as const;

/** Ícones de traço das telas de assinatura. */
export function PwIcon({ name, stroke, size = 20 }: { name: keyof typeof ICONS; stroke: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={ICONS[name]} stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
