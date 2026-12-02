import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { BRAND } from "./brand-paths";
import { color } from "./theme";

// Tela 00b (Abertura animada). O primeiro quadro é igual à splash nativa
// (monograma "v." de 56 dp sobre Forest), então a troca não aparece. Depois o
// trecho "estory" surge da esquerda para a direita, empurrando o ponto, e a
// tela some para revelar o app.

const MONOGRAM_GAP = 40; // espaço entre o "v" e o ponto no monograma, em unidades do logo
const SCALE = 56 / (BRAND.vWidth + MONOGRAM_GAP + BRAND.dotWidth);
const HEIGHT = BRAND.height * SCALE;
const ESTORY_WIDTH = BRAND.dotLeft - BRAND.vWidth;
// O monograma (do topo do "v" à base do ponto) fica centrado na tela, como na
// splash nativa; o logo completo tem a haste do "t" e a perna do "y" sobrando.
const MONOGRAM_CENTER = (154 + 664) / 2;
const OFFSET_Y = (BRAND.height / 2 - MONOGRAM_CENTER) * SCALE;

const HOLD_START = 300;
const REVEAL = 600;
const HOLD_END = 400;
const FADE = 250;

type Props = {
  /** A animação só começa quando o app por baixo está pronto. */
  start: boolean;
  /** Primeiro quadro desenhado: a splash nativa já pode sair. */
  onShown: () => void;
  onDone: () => void;
};

export function AberturaAnimada({ start, onShown, onDone }: Props) {
  const reveal = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const done = useRef(onDone);
  done.current = onDone;
  // Enquanto some, a abertura deixa os toques passarem para o app por baixo.
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!start) return;
    let cancelled = false;
    let animation: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (cancelled) return;
        const fadeOut = Animated.timing(opacity, { toValue: 0, duration: FADE, easing: Easing.out(Easing.quad), useNativeDriver: true });
        const fade: Animated.CompositeAnimation = {
          ...fadeOut,
          start: (callback) => {
            setFading(true);
            fadeOut.start(callback);
          },
        };
        animation = reduceMotion
          ? // Com redução de movimento, pula direto para o desaparecimento.
            Animated.sequence([Animated.delay(HOLD_START), fade])
          : Animated.sequence([
              Animated.delay(HOLD_START),
              // A largura não é animável pelo driver nativo.
              Animated.timing(reveal, { toValue: 1, duration: REVEAL, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: false }),
              Animated.delay(HOLD_END),
              fade,
            ]);
        animation.start(({ finished }) => finished && done.current());
      });
    return () => {
      cancelled = true;
      animation?.stop();
    };
  }, [start, reveal, opacity]);

  const width = reveal.interpolate({ inputRange: [0, 1], outputRange: [MONOGRAM_GAP * SCALE, ESTORY_WIDTH * SCALE] });

  return (
    <Animated.View
      testID="abertura"
      accessible
      accessibilityRole="image"
      accessibilityLabel="Vestory"
      accessibilityViewIsModal
      pointerEvents={fading ? "none" : "auto"}
      onLayout={onShown}
      style={[StyleSheet.absoluteFill, styles.root, { opacity }]}
    >
      <StatusBar style="light" />
      <View style={styles.row}>
        <Svg width={BRAND.vWidth * SCALE} height={HEIGHT} viewBox={`0 0 ${BRAND.vWidth} ${BRAND.height}`}>
          <Path d={BRAND.v} fill={BRAND.letterColor} />
        </Svg>
        <Animated.View style={{ width, height: HEIGHT, overflow: "hidden" }}>
          <Svg width={ESTORY_WIDTH * SCALE} height={HEIGHT} viewBox={`${BRAND.vWidth} 0 ${ESTORY_WIDTH} ${BRAND.height}`}>
            <Path d={BRAND.estory} fill={BRAND.letterColor} />
          </Svg>
        </Animated.View>
        <Svg width={BRAND.dotWidth * SCALE} height={HEIGHT} viewBox={`${BRAND.dotLeft} 0 ${BRAND.dotWidth} ${BRAND.height}`}>
          <Path d={BRAND.dot} fill={BRAND.dotColor} />
        </Svg>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center", zIndex: 10 },
  row: { flexDirection: "row", alignItems: "center", transform: [{ translateY: OFFSET_Y }] },
});
