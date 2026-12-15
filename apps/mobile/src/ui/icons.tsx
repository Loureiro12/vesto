import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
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

const styles = StyleSheet.create({
  pill: { width: 56, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  pillOn: { backgroundColor: color.surface.selected },
});
