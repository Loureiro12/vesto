import { Image } from "expo-image";
import { imageSource } from "@/lib/signed";
import { Preload } from "./kit";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";
import { color, radius, typography } from "./theme";

// Espera da geração de looks: as peças do próprio guarda-roupa se revezam em
// três blocos (parte de cima, parte de baixo e calçado), como quem experimenta
// combinações. As frases só acompanham a espera; não medem o progresso real.

const SWAP_MS = 1500;
const PHRASE_MS = 2600;
const MAX_PER_SLOT = 8;

const PHRASES = [
  "Olhando o seu guarda-roupa",
  "Testando combinações de peças",
  "Ajustando à ocasião e ao clima",
  "Dando os últimos retoques",
];

export type LookLoadingPieces = { top: string[]; bottom: string[]; footwear: string[] };

type Props = {
  /** Endereços das fotos das peças disponíveis, por bloco. */
  pieces: LookLoadingPieces;
  /** Resumo do pedido, por exemplo "Trabalho · Tarde · Meu estilo". */
  summary: string;
  title?: string;
};

export function LookLoading({ pieces, summary, title = "Montando seus looks" }: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [phrase, setPhrase] = useState(0);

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

  return (
    <View style={styles.root}>
      {/* As peças em movimento são enfeite: o leitor de tela lê só os textos. */}
      <View style={styles.board} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.column}>
          <Tile urls={pieces.top} delay={0} still={reduceMotion} style={{ flex: 1.3 }} />
          <Tile urls={pieces.footwear} delay={(SWAP_MS * 2) / 3} still={reduceMotion} style={{ flex: 0.8 }} />
        </View>
        <View style={styles.column}>
          <Tile urls={pieces.bottom} delay={SWAP_MS / 3} still={reduceMotion} style={{ flex: 1 }} />
        </View>
      </View>
      <View style={{ gap: 6, alignItems: "center" }}>
        <Text testID="generating" style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>
          {title}
        </Text>
        <View style={styles.phraseRow}>
          <Pulse still={reduceMotion} />
          <Text testID="generating-phrase" style={[typography.bodyLg, { color: color.text.secondary }]}>
            {PHRASES[phrase]}
          </Text>
        </View>
      </View>
      <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
        {summary}
        {"\n"}Só com as peças do seu guarda-roupa.
      </Text>
    </View>
  );
}

/** Um bloco do look: troca de peça a cada intervalo e flutua de leve. */
function Tile({
  urls,
  delay,
  still,
  style,
}: {
  urls: string[];
  delay: number;
  still: boolean;
  style: { flex: number };
}) {
  const list = urls.slice(0, MAX_PER_SLOT);
  const count = list.length;
  const [index, setIndex] = useState(0);
  const [float] = useState(() => new Animated.Value(0));


  useEffect(() => {
    if (still || count < 2) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      setIndex((current) => (current + 1) % count);
      interval = setInterval(() => setIndex((current) => (current + 1) % count), SWAP_MS);
    }, SWAP_MS / 2 + delay);
    return () => {
      clearTimeout(start);
      clearInterval(interval);
    };
  }, [still, count, delay]);

  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(float, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, delay, float]);

  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });
  const uri = list[index % Math.max(count, 1)];

  return (
    <Animated.View style={[styles.tile, style, { transform: [{ translateY }] }]}>
      {uri && <Image source={imageSource(uri)} contentFit="contain" transition={still ? 0 : 320} style={styles.tileImage} accessible={false} />}
      {/* As próximas fotos do rodízio já ficam no cache, com a mesma chave das outras telas. */}
      {count > 1 && <Preload uris={list} />}
    </Animated.View>
  );
}

/** O ponto da marca, pulsando ao lado da frase. */
function Pulse({ still }: { still: boolean }) {
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.5, duration: 600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 600, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, scale]);
  return <Animated.View style={[styles.dot, { transform: [{ scale }] }]} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", gap: 24, padding: 24 },
  board: { flexDirection: "row", gap: 10, width: 264, height: 300 },
  column: { flex: 1, gap: 10 },
  tile: {
    borderRadius: radius.cardLg,
    backgroundColor: color.background.surface,
    borderWidth: 1,
    borderColor: color.border.default,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  tileImage: { position: "absolute", top: 10, right: 10, bottom: 10, left: 10 },
  phraseRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.brand.primary },
});
