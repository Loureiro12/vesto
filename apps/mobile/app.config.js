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

module.exports = ({ config }) => {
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
