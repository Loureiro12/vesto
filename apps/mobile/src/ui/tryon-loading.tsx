import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { imageSource } from "@/lib/signed";
import { color, radius, typography } from "./theme";

// Espera da prévia do provador: uma moldura com uma silhueta neutra e um
// brilho passando, e as peças do look em quadros que sobem e ganham um ✓, uma
// de cada vez. A silhueta não é a foto da pessoa: a prévia de verdade só
// aparece quando fica pronta. As frases acompanham a espera; não medem progresso.

const CYCLE_MS = 7000;
const SHINE_MS = 2400;
const BREATH_MS = 3000;
const PHRASE_MS = 2600;
const MAX_PIECES = 4;
const FRAME = { width: 190, height: 262 };

const PHRASES = ["Preparando a sua foto", "Vestindo peça por peça", "Ajustando o caimento e a luz", "Dando os últimos retoques"];

export function TryonLoading({ pieces }: { pieces: string[] }) {
  const shown = pieces.slice(0, MAX_PIECES);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [phrase, setPhrase] = useState(0);
  const [cycle] = useState(() => new Animated.Value(0));
  const [shine] = useState(() => new Animated.Value(0));
  const [breath] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((value) => !cancelled && setReduceMotion(value));
    return () => {
      cancelled = true;
    };
  }, []);

  // As frases avançam e param na última: a espera pode durar mais que elas.
  useEffect(() => {
    if (phrase >= PHRASES.length - 1) return;
    const timer = setTimeout(() => setPhrase((index) => index + 1), PHRASE_MS);
    return () => clearTimeout(timer);
  }, [phrase]);

  useEffect(() => {
    if (reduceMotion) return;
    const loops = [
      Animated.loop(Animated.timing(cycle, { toValue: 1, duration: CYCLE_MS, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(
        Animated.sequence([
          Animated.timing(shine, { toValue: 1, duration: SHINE_MS * 0.6, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.delay(SHINE_MS * 0.4),
          Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(breath, { toValue: 1, duration: BREATH_MS / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(breath, { toValue: 0, duration: BREATH_MS / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    ];
    for (const loop of loops) loop.start();
    return () => {
      for (const loop of loops) loop.stop();
    };
  }, [reduceMotion, cycle, shine, breath]);

  return (
    <View testID="tryon-working" style={styles.root}>
      {/* A moldura e as peças em movimento são enfeite: o leitor de tela lê só os textos. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignItems: "center", gap: 18 }}>
        <Animated.View style={[styles.frame, { transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }] }]}>
          <Svg width={152} height={FRAME.height} viewBox="0 0 220 380">
            <Circle cx={110} cy={36} r={24} fill={SILHOUETTE} />
            <Rect x={100} y={56} width={20} height={16} rx={6} fill={SILHOUETTE} />
            <Path
              fill={SILHOUETTE}
              d="M70 72 H150 Q166 74 170 92 L182 178 Q183 188 174 189 Q166 190 164 180 L154 118 V204 H66 V118 L56 180 Q54 190 46 189 Q37 188 38 178 L50 92 Q54 74 70 72 Z"
            />
            <Path fill={SILHOUETTE} d="M66 200 H154 L150 344 Q149 354 139 354 H126 Q117 354 116 344 L110 240 L104 344 Q103 354 94 354 H81 Q71 354 70 344 Z" />
          </Svg>
          {!reduceMotion && (
            <Animated.View style={[styles.shine, { transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-110, FRAME.width + 20] }) }] }]}>
              <Svg width={90} height={FRAME.height}>
                <Defs>
                  <LinearGradient id="brilho" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
                    <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.75} />
                    <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width={90} height={FRAME.height} fill="url(#brilho)" />
              </Svg>
            </Animated.View>
          )}
        </Animated.View>
        {shown.length > 0 && (
          <View style={styles.pieces}>
            {shown.map((uri, index) => (
              <Piece key={uri} uri={uri} cycle={cycle} start={0.02 + index * (0.72 / shown.length)} still={reduceMotion} />
            ))}
          </View>
        )}
      </View>
      <View style={{ gap: 6, alignItems: "center" }}>
        <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Montando a sua prévia</Text>
        <Text testID="tryon-phrase" style={[typography.bodyLg, { color: color.text.secondary, textAlign: "center" }]}>
          {PHRASES[phrase]}
        </Text>
      </View>
      <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
        Pode levar até um minuto. Você pode sair desta tela: a prévia fica salva junto do look.
      </Text>
    </View>
  );
}

/** Uma peça do look: na vez dela, sobe e ganha a borda da marca; depois fica com o ✓ até o ciclo recomeçar. */
function Piece({ uri, cycle, start, still }: { uri: string; cycle: Animated.Value; start: number; still: boolean }) {
  const turn = [0, start, start + 0.06, start + 0.2, start + 0.26, 1];
  const lift = cycle.interpolate({ inputRange: turn, outputRange: [0, 0, -6, -6, 0, 0] });
  const ring = cycle.interpolate({ inputRange: turn, outputRange: [0, 0, 1, 1, 0, 0] });
  const done = cycle.interpolate({ inputRange: [0, start + 0.2, start + 0.26, 0.92, 1], outputRange: [0, 0, 1, 1, 0] });
  return (
    <Animated.View style={[styles.piece, { transform: [{ translateY: lift }] }]}>
      <Image source={imageSource(uri)} contentFit="contain" style={styles.pieceImage} accessible={false} />
      {!still && <Animated.View style={[styles.pieceRing, { opacity: ring }]} />}
      {!still && (
        <Animated.View style={[styles.check, { opacity: done, transform: [{ scale: done.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Svg width={14} height={14} viewBox="0 0 24 24">
            <Path d="M5 12l5 5 9-10" fill="none" stroke={color.text.onPrimary} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const SILHOUETTE = "#D3D0C4";
const FRAME_GROUND = "#F1EFE8";

const styles = StyleSheet.create({
  root: { borderRadius: radius.cardLg, backgroundColor: color.background.surface, borderWidth: 1, borderColor: color.border.default, paddingHorizontal: 20, paddingVertical: 22, gap: 18, alignItems: "center" },
  frame: { width: FRAME.width, height: FRAME.height, borderRadius: 16, backgroundColor: FRAME_GROUND, overflow: "hidden", alignItems: "center" },
  shine: { position: "absolute", top: 0, left: 0 },
  pieces: { flexDirection: "row", gap: 12, justifyContent: "center", paddingTop: 6 },
  piece: { width: 68, height: 68, borderRadius: 16, backgroundColor: color.background.surface, borderWidth: 2, borderColor: color.border.default, alignItems: "center", justifyContent: "center" },
  pieceImage: { width: 48, height: 48 },
  pieceRing: { position: "absolute", top: -2, left: -2, right: -2, bottom: -2, borderRadius: 16, borderWidth: 2, borderColor: color.brand.primary },
  check: { position: "absolute", top: -8, right: -8, width: 24, height: 24, borderRadius: 12, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
});
