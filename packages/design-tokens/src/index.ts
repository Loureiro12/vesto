import tokens from "./tokens.json";

// tokens.json é a cópia fiel de vesto-handoff/tokens.json.
export const color = tokens.color;
export const space = tokens.space;
export const radius = tokens.radius;
export const size = tokens.size;

export const fontFamily = {
  heading: { semibold: "SpaceGrotesk_600SemiBold", bold: "SpaceGrotesk_700Bold" },
  body: {
    regular: "Inter_400Regular",
    medium: "Inter_500Medium",
    semibold: "Inter_600SemiBold",
  },
} as const;

type TextStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: "uppercase";
};

/** Estilos de texto do handoff prontos para o StyleSheet do React Native. */
export const typography = {
  wordmark: { fontFamily: fontFamily.heading.bold, fontSize: 32, letterSpacing: -1 },
  headingXl: { fontFamily: fontFamily.heading.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.5 },
  headingLg: { fontFamily: fontFamily.heading.semibold, fontSize: 26, letterSpacing: -0.5 },
  headingMd: { fontFamily: fontFamily.heading.semibold, fontSize: 24, letterSpacing: -0.4 },
  headingSm: { fontFamily: fontFamily.heading.semibold, fontSize: 22, letterSpacing: -0.4 },
  titleSection: { fontFamily: fontFamily.body.semibold, fontSize: 16 },
  bodyLg: { fontFamily: fontFamily.body.regular, fontSize: 15, lineHeight: 22.5 },
  bodyMd: { fontFamily: fontFamily.body.regular, fontSize: 14, lineHeight: 21 },
  bodySm: { fontFamily: fontFamily.body.regular, fontSize: 13, lineHeight: 19 },
  button: { fontFamily: fontFamily.body.semibold, fontSize: 16 },
  overline: { fontFamily: fontFamily.body.semibold, fontSize: 12, letterSpacing: 0.8, textTransform: "uppercase" },
  tag: { fontFamily: fontFamily.body.semibold, fontSize: 12 },
} as const satisfies Record<string, TextStyle>;
