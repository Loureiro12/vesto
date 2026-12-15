import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

// No app instalado quem manda na barra de status é a tela nativa. No Android,
// depois que uma tela pede ícones claros, as telas sem opção também ficam com
// ícones claros (padrão do react-native-screens) e o relógio some no fundo
// claro. Por isso lá toda pilha declara o estilo. No Expo Go do iPhone a opção
// não é aceita, e quem resolve é o <StatusBar> da própria tela.
const iosExpoGo = Platform.OS === "ios" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** Para o `screenOptions` de cada pilha. */
export const lightScreen = Platform.OS === "android" ? { statusBarStyle: "dark" as const } : {};

/** Para telas de fundo escuro. */
export const darkScreen = iosExpoGo ? {} : { statusBarStyle: "light" as const };
