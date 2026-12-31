import { Image } from "expo-image";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { catalogPiece, type Category, type Subcategory } from "@vesto/domain";
import { CATALOG_IMAGES } from "@/lib/catalog-images";

// Imagem de uma peça do catálogo de sugestões: a foto ou, enquanto ela não
// existe, um desenho simples na cor da peça. O desenho também serve à peça da
// pessoa cadastrada sem foto.

const SHAPES: Partial<Record<Category | "SHORT_TOP" | "SHORTS", string>> = {
  TOP: "M38 12 22 19 8 66l14 5 8-24v41h40V47l8 24 14-5-14-47-16-7a12 9 0 0 1-24 0Z",
  SHORT_TOP: "M38 12 20 20 6 42l14 9 10-9v46h40V42l10 9 14-9-14-22-18-8a12 9 0 0 1-24 0Z",
  BOTTOM: "M30 8h40l8 84H57l-7-58-7 58H22Z",
  SHORTS: "M28 24h44l8 48H55l-5-22-5 22H20Z",
  FOOTWEAR: "M10 36c10 5 20 3 27-5 10 14 23 20 41 23 9 2 13 7 13 14H10Z",
};
const SHORT_SLEEVE: Subcategory[] = ["T_SHIRT", "POLO", "TANK_TOP"];
const SHORTS: Subcategory[] = ["CASUAL_SHORTS", "SPORT_SHORTS", "DENIM_SHORTS"];

export function GarmentShape({ category, subcategory, hex }: { category: Category; subcategory: Subcategory; hex: string }) {
  const shape = SHORT_SLEEVE.includes(subcategory) ? "SHORT_TOP" : SHORTS.includes(subcategory) ? "SHORTS" : category === "OUTERWEAR" ? "TOP" : category;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
      <Path d={SHAPES[shape] ?? SHAPES.TOP!} fill={hex} stroke="#8A8F86" strokeWidth={1.4} strokeLinejoin="round" />
    </Svg>
  );
}

export function SuggestedPhoto({ id, style }: { id: string; style?: StyleProp<ViewStyle> }) {
  const piece = catalogPiece(id);
  if (!piece) return <View style={style} />;
  const { attributes } = piece;
  const photo = CATALOG_IMAGES[id];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={attributes.name} style={style}>
      {photo ? (
        <Image source={photo} contentFit="contain" style={StyleSheet.absoluteFill} />
      ) : (
        <GarmentShape category={attributes.category} subcategory={attributes.subcategory} hex={attributes.colorPrimary.hex} />
      )}
    </View>
  );
}
