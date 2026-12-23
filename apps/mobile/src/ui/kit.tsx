import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOnline } from "@/lib/query";
import { imageFailed, imageSource } from "@/lib/signed";
import { FieldScrollContext, useFieldScroll } from "./field-scroll";
import { Private } from "./private";
import { color, radius, size, space, typography } from "./theme";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "text" | "danger";
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, variant = "primary", disabled, loading, testID, style }: ButtonProps) {
  const inactive = disabled || loading;
  const onDark = variant === "primary";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === "primary" && styles.buttonPrimary,
        variant === "secondary" && styles.buttonSecondary,
        variant === "text" && styles.buttonText,
        variant === "danger" && styles.buttonText,
        pressed && { opacity: 0.85 },
        inactive && { opacity: 0.45 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={onDark ? color.text.onPrimary : color.brand.primary} />
      ) : (
        <Text
          style={[
            typography.button,
            { color: onDark ? color.text.onPrimary : variant === "danger" ? color.feedback.error : color.brand.primary },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

type ScreenProps = {
  title?: string;
  /** "back" mostra ‹, "close" mostra ×. */
  leading?: "back" | "close";
  onLeading?: () => void;
  trailing?: ReactNode;
  centeredTitle?: boolean;
  /** Fica fixo logo abaixo do cabeçalho (ex.: progresso das etapas). */
  subheader?: ReactNode;
  footer?: ReactNode;
  dark?: boolean;
  scroll?: boolean;
  children: ReactNode;
};

export function Screen({ title, leading, onLeading, trailing, centeredTitle, subheader, footer, dark, scroll = true, children }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const background = dark ? color.dark.background : color.background.primary;
  const foreground = dark ? color.dark.text : color.text.primary;
  const field = useFieldScroll();
  const online = useOnline();
  const body = scroll ? (
    <FieldScrollContext.Provider value={field.reveal}>
      <ScrollView ref={field.scroll} onScroll={field.onScroll} onLayout={field.onLayout} scrollEventThrottle={32} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </FieldScrollContext.Provider>
  ) : (
    <View style={[styles.content, { flex: 1 }]}>{children}</View>
  );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: background, paddingTop: insets.top + 12 }}
    >
      {/* Em tela escura (captura de peça), relógio e ícones do sistema ficam claros. */}
      {dark && <StatusBar style="light" />}
      {/* Sem rede, as telas seguem com o que já está no aparelho; a faixa avisa. */}
      {!online && !dark && (
        <View testID="offline-strip" accessibilityRole="alert" style={styles.offline}>
          <Text style={[typography.bodySm, { color: color.dark.text, fontFamily: typography.button.fontFamily }]}>Sem conexão</Text>
          <Text numberOfLines={1} style={[typography.bodySm, { color: color.dark.textMuted, flexShrink: 1 }]}>
            Mostrando o que já está no aparelho
          </Text>
        </View>
      )}
      {(title || leading || trailing) && (
        <View style={styles.header}>
          {leading && (
            <Pressable
              testID={leading === "back" ? "nav-back" : "nav-close"}
              accessibilityRole="button"
              accessibilityLabel={leading === "back" ? "Voltar" : "Fechar"}
              hitSlop={12}
              onPress={onLeading}
              style={[styles.headerIcon, centeredTitle && { minWidth: 44 }]}
            >
              <Text style={{ fontSize: 30, lineHeight: 34, color: foreground }}>{leading === "back" ? "‹" : "×"}</Text>
            </Pressable>
          )}
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[
              centeredTitle ? typography.titleSection : typography.headingMd,
              { color: foreground, flex: 1, textAlign: centeredTitle ? "center" : "left" },
            ]}
          >
            {title}
          </Text>
          <View style={[styles.headerIcon, { alignItems: "flex-end", minWidth: centeredTitle ? 44 : 0 }]}>{trailing}</View>
        </View>
      )}
      {subheader && <View style={{ paddingHorizontal: space.screenX, paddingTop: 4, paddingBottom: 8 }}>{subheader}</View>}
      {body}
      {footer && <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.screenBottom) }]}>{footer}</View>}
    </KeyboardAvoidingView>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[
                typography.bodyLg,
                // Com quatro opções o rótulo precisa caber em uma linha só.
                { fontFamily: typography.button.fontFamily, fontSize: options.length > 3 ? 13 : 15, color: selected ? color.text.primary : color.text.secondary },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress, testID, block }: { label: string; selected: boolean; onPress: () => void; testID?: string; block?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, block && styles.chipBlock, selected && styles.chipSelected]}
    >
      <Text style={[typography.bodyLg, { fontFamily: typography.titleSection.fontFamily, fontSize: 15, color: selected ? color.text.onPrimary : color.text.primary }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Linha "rótulo — valor ›" das listas de atributos. */
export function Row({
  label,
  value,
  onPress,
  tag,
  swatch,
  last,
  danger,
  testID,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  tag?: string;
  swatch?: string;
  last?: boolean;
  danger?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${label}: ${value}${tag ? `, ${tag}` : ""}`}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.row, !last && styles.rowDivider]}
    >
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{label}</Text>
      <View style={styles.rowValue}>
        {tag && (
          <View style={styles.tag}>
            <Text style={[typography.tag, { color: color.feedback.warningText, fontSize: 11 }]}>{tag}</Text>
          </View>
        )}
        {swatch && <View style={[styles.swatch, { backgroundColor: swatch }]} />}
        <Text
          numberOfLines={1}
          style={[typography.bodyLg, { fontFamily: typography.titleSection.fontFamily, color: danger ? color.feedback.error : color.text.primary, flexShrink: 1 }]}
        >
          {value}
          {onPress ? " ›" : ""}
        </Text>
      </View>
    </Pressable>
  );
}

/** Foto da peça, ou um bloco neutro enquanto não há imagem. */
type PhotoProps = {
  uri?: string;
  style?: StyleProp<ViewStyle>;
  label?: string;
  fit?: "cover" | "contain";
  /**
   * Mostra um indicador enquanto a imagem não aparece: tanto na espera pelo
   * endereço da foto quanto no download dela. Para imagens grandes; nas
   * miniaturas de grade o bloco neutro já basta.
   */
  loader?: boolean;
  /** Foto da própria pessoa ou enviada por ela sem tratamento: fica coberta na gravação de sessão. */
  isPrivate?: boolean;
};

export function Photo({ uri, style, label, fit = "cover", loader, isPrivate }: PhotoProps) {
  // Qual endereço já terminou de carregar (ou falhou). Trocar de foto volta a mostrar o indicador.
  const [settled, setSettled] = useState<string | null>(null);
  const loading = loader && (!uri || settled !== uri);
  const Container = isPrivate ? Private : View;
  return (
    <Container style={[styles.photo, style]}>
      {uri && (
        <Image
          source={imageSource(uri)}
          accessibilityLabel={label}
          contentFit={fit}
          transition={150}
          onLoad={() => setSettled(uri)}
          onError={() => {
            setSettled(uri);
            imageFailed(uri);
          }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {loading && (
        <View style={[StyleSheet.absoluteFill, styles.photoLoader]} accessibilityRole="progressbar" accessibilityLabel="Carregando a foto">
          <ActivityIndicator color={color.brand.primary} />
        </View>
      )}
    </Container>
  );
}

/**
 * Deixa fotos prontas no cache antes de aparecerem, com a mesma chave que a
 * tela vai usar depois. Não ocupa espaço nem é lido por leitores de tela.
 */
export function Preload({ uris }: { uris: (string | undefined)[] }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.preload}>
      {uris.map((uri) => uri && <Image key={uri} source={imageSource(uri)} style={styles.preloadImage} onError={() => imageFailed(uri)} />)}
    </View>
  );
}

/**
 * Bloco de espera com a forma do conteúdo que vai chegar. Pulsa de leve; com
 * "reduzir movimento" ligado no sistema, fica parado.
 */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (cancelled || reduceMotion) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
          ]),
        );
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);
  return <Animated.View style={[styles.skeleton, style, { opacity }]} />;
}

export function InfoBox({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warning" | "error" }) {
  const background = tone === "warning" ? color.feedback.warningBg : tone === "error" ? "#F6E4E1" : color.surface.selected;
  const foreground = tone === "warning" ? color.feedback.warningText : tone === "error" ? color.feedback.error : color.text.tertiary;
  return (
    <View style={[styles.infoBox, { backgroundColor: background }]}>
      <Text style={[typography.bodySm, { color: foreground }]}>{children}</Text>
    </View>
  );
}

/** Painel inferior com uma lista de opções (seletor de atributo). */
export function OptionSheet<T extends string | number>({
  visible,
  title,
  options,
  selected,
  multiple,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { value: T; label: string; section?: string; swatch?: string }[];
  selected: T[];
  multiple?: boolean;
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  let section: string | undefined;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Fechar" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <Text style={[typography.headingSm, { color: color.text.primary }]}>{title}</Text>
          <Pressable testID="sheet-done" accessibilityRole="button" hitSlop={12} onPress={onClose}>
            <Text style={[typography.button, { color: color.brand.primary }]}>{multiple ? "Concluir" : "Fechar"}</Text>
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 440 }}>
          {options.map((option) => {
            const isSelected = selected.includes(option.value);
            const header = option.section !== section ? option.section : undefined;
            section = option.section;
            return (
              <View key={String(option.value)}>
                {header && <Text style={[typography.overline, styles.sheetSection]}>{header}</Text>}
                <Pressable
                  testID={`option-${option.value}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => onSelect(option.value)}
                  style={[styles.sheetOption, isSelected && { backgroundColor: color.surface.selected }]}
                >
                  {option.swatch && <View style={[styles.swatch, { backgroundColor: option.swatch }]} />}
                  <Text style={[typography.bodyLg, { color: color.text.primary, flex: 1 }]}>{option.label}</Text>
                  {isSelected && <Text style={[typography.button, { color: color.brand.primary }]}>✓</Text>}
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 }}>{children}</View>;
}

const styles = StyleSheet.create({
  offline: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: color.dark.background, borderRadius: radius.input, paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: space.screenX, marginBottom: 10 },
  preload: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  preloadImage: { width: 1, height: 1 },
  button: { minHeight: size.buttonPrimary, borderRadius: radius.control, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  buttonPrimary: { backgroundColor: color.brand.primary },
  buttonSecondary: { minHeight: size.buttonSecondary, borderWidth: 1.5, borderColor: color.brand.primary, backgroundColor: color.background.surface },
  buttonText: { minHeight: size.touchMin },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.screenX, minHeight: 48, gap: 8 },
  headerIcon: { minHeight: 44, justifyContent: "center" },
  content: { paddingHorizontal: space.screenX, paddingTop: 12, paddingBottom: 24, gap: space.section },
  footer: { paddingHorizontal: space.screenX, paddingTop: 12, gap: space.itemTight, backgroundColor: "transparent" },
  segmented: { flexDirection: "row", backgroundColor: color.surface.segmented, borderRadius: radius.control, padding: 4 },
  segment: { flex: 1, minHeight: 44, borderRadius: radius.segment, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  segmentSelected: { backgroundColor: color.background.surface },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
  chipBlock: { borderRadius: radius.input, paddingHorizontal: 4 },
  chipSelected: { backgroundColor: color.brand.primary, borderColor: color.brand.primary },
  card: { backgroundColor: color.background.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border.default, paddingHorizontal: space.cardPadding },
  row: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.default },
  rowValue: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  tag: { backgroundColor: color.feedback.warningBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  swatch: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: color.border.input },
  skeleton: { backgroundColor: color.surface.track, borderRadius: 10 },
  photoLoader: { alignItems: "center", justifyContent: "center" },
  photo: { backgroundColor: color.surface.placeholder, borderRadius: radius.tile, overflow: "hidden" },
  infoBox: { borderRadius: radius.control, padding: 14 },
  scrim: { flex: 1, backgroundColor: color.overlay.scrim },
  sheet: { backgroundColor: color.background.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10 },
  sheetHandle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: color.border.default },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingVertical: 14 },
  sheetSection: { color: color.text.secondary, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 6 },
  sheetOption: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 24 },
});
