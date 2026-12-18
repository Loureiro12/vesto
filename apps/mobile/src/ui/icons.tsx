import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import type { Climate, Occasion, Period } from "@vesto/domain";
import { color } from "./theme";

// Ícones de traço da barra inferior, no padrão do handoff: 24 px, traço de 2
// px, pontas arredondadas. A aba ativa ganha um fundo em pílula e o traço na
// cor da marca, para ficar evidente onde a pessoa está.

export type TabIconName = "home" | "wardrobe" | "looks" | "evolution" | "profile";

const SHAPES: Record<TabIconName, (stroke: string, fill: string) => React.ReactNode> = {
  // Casa
  home: (stroke, fill) => (
    <>
      <Path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19Z" stroke={stroke} fill={fill} />
      <Path d="M9.5 20.5v-6h5v6" stroke={stroke} fill="none" />
    </>
  ),
  // Cabide
  wardrobe: (stroke, fill) => (
    <>
      <Path d="M12 8.5V7.2a2.2 2.2 0 1 0-2.2-2.2" stroke={stroke} fill="none" />
      <Path d="M12 8.5 3.6 15a1.4 1.4 0 0 0 .9 2.5h15a1.4 1.4 0 0 0 .9-2.5Z" stroke={stroke} fill={fill} />
    </>
  ),
  // Estrela de quatro pontas
  looks: (stroke, fill) => (
    <Path d="M12 3c.6 4.6 2.4 8.4 9 9-6.6.6-8.4 4.4-9 9-.6-4.6-2.4-8.4-9-9 6.600-.6 8.400-4.400 9-9Z" stroke={stroke} fill={fill} />
  ),
  // Linha de tendência subindo
  evolution: (stroke) => (
    <>
      <Path d="m3 17 6-6 4 4 8-8" stroke={stroke} fill="none" />
      <Path d="M15 7h6v6" stroke={stroke} fill="none" />
    </>
  ),
  // Pessoa
  profile: (stroke, fill) => (
    <>
      <Circle cx={12} cy={8} r={4} stroke={stroke} fill={fill} />
      <Path d="M4.500 20.500a7.500 7.500 0 0 1 15 0" stroke={stroke} fill="none" />
    </>
  ),
};

export function TabIcon({ name, focused }: { name: TabIconName; focused: boolean }) {
  const stroke = focused ? color.brand.primary : color.text.tertiary;
  // Na aba ativa a forma principal ganha um preenchimento suave.
  const fill = focused ? color.brand.secondary : "none";
  return (
    <View style={[styles.pill, focused && styles.pillOn]}>
      <Svg width={24} height={24} viewBox="0 0 24 24" strokeWidth={focused ? 2.2 : 2} strokeLinecap="round" strokeLinejoin="round">
        {SHAPES[name](stroke, fill)}
      </Svg>
    </View>
  );
}

// Ícones das escolhas de "Criar look": ocasião, período e clima.
export type ChoiceIconName = Occasion | Period | Climate | "PROFILE";

const CHOICES: Record<ChoiceIconName, string> = {
  EVERYDAY: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5",
  WORK: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  MEETING: "M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5",
  DATE: "M12 20S4 15 4 9.5A4 4 0 0 1 12 8a4 4 0 0 1 8 1.5C20 15 12 20 12 20z",
  RESTAURANT: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 2-3.5 6-3.5 10H17",
  PARTY: "M5 4h14l-7 8zM12 12v8M8 20h8",
  WEDDING: "M9 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10M15 20a5 5 0 1 0-2.5-9.3M7 6l2-2 2 2-2 3z",
  TRAVEL: "M6 8h12v12H6zM9 8V4h6v4M10 12v4M14 12v4",
  OTHER: "M4 20h4L19 9l-4-4L4 16v4M13 7l4 4",
  MORNING: "M3 18h18M6 18a6 6 0 0 1 12 0M12 5v3M5 9l2 2M19 9l-2 2",
  AFTERNOON: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  NIGHT: "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z",
  HOT: "M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0M12 9v8",
  MILD: "M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z",
  COLD: "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5",
  PROFILE: "M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M5 20c.6-4 3.4-6 7-6s6.4 2 7 6",
};

export function ChoiceIcon({ name, size = 24 }: { name: ChoiceIconName; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d={CHOICES[name]} stroke={color.brand.primary} fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  pill: { width: 56, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  pillOn: { backgroundColor: color.surface.selected },
});
