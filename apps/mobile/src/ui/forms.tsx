import { useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { useRevealField, type InputInstance } from "./field-scroll";
import { Private } from "./private";
import { color, radius, typography } from "./theme";

export function TextField({
  label,
  error,
  onFocus,
  style,
  secureTextEntry,
  testID,
  ...input
}: TextInputProps & { label: string; error?: string | null }) {
  const ref = useRef<InputInstance>(null);
  const reveal = useRevealField();
  // Campos de senha ganham o olhinho para conferir o que foi digitado.
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[typography.bodyMd, { fontFamily: typography.titleSection.fontFamily, color: color.text.primary }]}>{label}</Text>
      <Private>
        <TextInput
          accessibilityLabel={label}
          ref={ref}
          testID={testID}
          placeholderTextColor={color.text.secondary}
          {...input}
          secureTextEntry={secureTextEntry && !shown}
          onFocus={(event) => {
            if (ref.current) reveal?.(ref.current);
            onFocus?.(event);
          }}
          style={[
            typography.bodyLg,
            styles.input,
            input.multiline ? { paddingTop: 12, paddingBottom: 12 } : null,
            secureTextEntry ? { paddingRight: 52 } : null,
            error ? { borderColor: color.feedback.error } : null,
            style,
          ]}
        />
        {secureTextEntry && (
          <Pressable
            testID={testID ? `${testID}-toggle` : undefined}
            accessibilityRole="button"
            accessibilityLabel={shown ? "Ocultar senha" : "Mostrar senha"}
            hitSlop={4}
            onPress={() => setShown((value) => !value)}
            style={styles.eye}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7-10-7-10-7Z" stroke={color.text.secondary} fill="none" />
              <Circle cx={12} cy={12} r={3} stroke={color.text.secondary} fill="none" />
              {shown && <Path d="M4 4l16 16" stroke={color.text.secondary} fill="none" />}
            </Svg>
          </Pressable>
        )}
      </Private>
      {error ? (
        <Text accessibilityRole="alert" style={[typography.bodySm, { color: color.feedback.error }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Cartão de seleção única do onboarding, com marcador à direita. */
export function SelectCard({
  title,
  hint,
  selected,
  onPress,
  testID,
}: {
  title: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={hint ? `${title}. ${hint}` : title}
      onPress={onPress}
      style={[styles.selectCard, selected && styles.selectCardOn]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>{title}</Text>
        {hint && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{hint}</Text>}
      </View>
      <View style={[styles.radio, selected && { borderColor: color.brand.primary, backgroundColor: color.brand.primary }]}>
        {selected && <View style={styles.radioDot} />}
      </View>
    </Pressable>
  );
}

export function ProgressBar({ value, height = 8 }: { value: number; height?: number }) {
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: color.surface.track, overflow: "hidden" }}>
      <View style={{ height, borderRadius: height / 2, width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color.brand.primary }} />
    </View>
  );
}

export function Tag({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "warning" | "dark" | "light" | "brand" }) {
  const background = { neutral: color.surface.selected, warning: color.feedback.warningBg, dark: color.dark.background, light: color.background.primary, brand: color.brand.primary }[tone];
  const foreground = { neutral: color.text.onSelected, warning: color.feedback.warningText, dark: color.dark.text, light: color.text.primary, brand: color.text.onPrimary }[tone];
  return (
    <View style={{ backgroundColor: background, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" }}>
      <Text style={[typography.tag, { color: foreground }]}>{label}</Text>
    </View>
  );
}

export function Checkbox({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.checkbox, checked && { backgroundColor: color.brand.primary, borderColor: color.brand.primary }]}>
      {checked && <Text style={{ color: color.text.onPrimary, fontSize: 15, lineHeight: 17 }}>✓</Text>}
    </View>
  );
}

/** Anel do alinhamento (tela 25): 112 px, traço de 12 px. */
/** Com `unit`, o número aparece sem "%" e a unidade vai embaixo (ex.: "pontos"). */
export function ScoreRing({ value, unit }: { value: number; unit?: string }) {
  const size = 112;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessibilityLabel={unit ? `Alinhamento de ${value} ${unit}` : `Alinhamento de ${value}%`}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.brand.primaryMid} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color.background.primary}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${(circumference * value) / 100} ${circumference}`}
        />
      </Svg>
      <Text style={{ fontFamily: typography.headingXl.fontFamily, fontSize: 28, lineHeight: 30, color: color.text.onPrimary }}>
        {unit ? value : `${value}%`}
      </Text>
      {unit && <Text style={[typography.tag, { color: color.text.onPrimaryMuted }]}>{unit}</Text>}
    </View>
  );
}

/** Painel inferior com conteúdo livre (categorizar, descartar, adicionar referência). */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* O painel sobe junto com o teclado, para o campo e os botões não ficarem cobertos. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <View style={styles.handle} />
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: color.border.input, backgroundColor: color.background.surface, paddingHorizontal: 14, color: color.text.primary },
  eye: { position: "absolute", right: 4, top: 4, bottom: 4, width: 44, alignItems: "center", justifyContent: "center" },
  selectCard: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, paddingHorizontal: 16, paddingVertical: 10 },
  selectCardOn: { borderWidth: 2, borderColor: color.brand.primary, backgroundColor: color.surface.selected, paddingHorizontal: 15 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: color.border.input, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.background.surface },
  checkbox: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, borderColor: color.border.input, alignItems: "center", justifyContent: "center" },
  scrim: { flex: 1, backgroundColor: color.overlay.scrim },
  sheet: { backgroundColor: color.background.primary, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10, paddingHorizontal: 24, gap: 14 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: color.border.default },
});
