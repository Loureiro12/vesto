// Ajustes sobre o app.json que dependem do ambiente do build.
//
// "Sign in with Apple" é uma capacidade do App ID: se o app a pedir e o perfil
// de assinatura não a tiver, o build falha. Por isso ela só entra quando o
// login com Apple está ligado em EXPO_PUBLIC_AUTH_PROVIDERS. Ao ligar pela
// primeira vez, rode o build no modo interativo (sem --non-interactive) para o
// EAS atualizar o App ID e o perfil na Apple.
const { withEntitlementsPlist } = require("expo/config-plugins");

// O Expo aplica o plugin do expo-apple-authentication sozinho, só por o pacote
// estar instalado, e ele sempre declara a capacidade. Este ajuste roda depois
// e a retira.
const withoutAppleSignIn = (config) =>
  withEntitlementsPlist(config, (entitlements) => {
    delete entitlements.modResults["com.apple.developer.applesignin"];
    return entitlements;
  });

// SDK da Meta (Facebook), para medir instalações e eventos dos anúncios. Só
// entra no build quando o ID do app e o token do cliente estão definidos; os
// dois ficam no painel da Meta (Configurações do app > Básico e > Avançado).
// O token do cliente não é segredo: ele vai dentro do app publicado.
const TRACKING_MESSAGE =
  "O Vestory usa este identificador para medir o resultado dos seus anúncios e mostrar divulgações mais relevantes para você.";

const withMeta = (config) => {
  const appID = process.env.EXPO_PUBLIC_META_APP_ID;
  const clientToken = process.env.EXPO_PUBLIC_META_CLIENT_TOKEN;
  if (!appID || !clientToken) return config;
  return {
    ...config,
    plugins: [
      ...config.plugins,
      [
        "react-native-fbsdk-next",
        {
          appID,
          clientToken,
          displayName: config.name,
          scheme: `fb${appID}`,
          // O app liga o SDK em src/lib/meta.ts, depois do pedido de rastreamento do iOS.
          isAutoInitEnabled: false,
          autoLogAppEventsEnabled: true,
          advertiserIDCollectionEnabled: false,
          iosUserTrackingPermission: TRACKING_MESSAGE,
        },
      ],
      ["expo-tracking-transparency", { userTrackingPermission: TRACKING_MESSAGE }],
    ],
  };
};

module.exports = ({ config: base }) => {
  const config = withMeta(base);
  const providers = (process.env.EXPO_PUBLIC_AUTH_PROVIDERS ?? "")
    .split(",")
    .map((provider) => provider.trim().toLowerCase());
  if (providers.includes("apple")) return config;
  return {
    ...config,
    ios: { ...config.ios, usesAppleSignIn: false },
    plugins: [
      ...config.plugins.filter((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== "expo-apple-authentication"),
      withoutAppleSignIn,
    ],
  };
};
