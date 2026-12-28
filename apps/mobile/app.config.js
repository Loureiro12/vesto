// Ajustes sobre o app.json que dependem do ambiente do build.
//
// "Sign in with Apple" é uma capacidade do App ID: se o app a pedir e o perfil
// de assinatura não a tiver, o build falha. Por isso ela só entra quando o
// login com Apple está ligado em EXPO_PUBLIC_AUTH_PROVIDERS. Ao ligar pela
// primeira vez, rode o build no modo interativo (sem --non-interactive) para o
// EAS atualizar o App ID e o perfil na Apple.
const fs = require("fs");
const path = require("path");
const { AndroidConfig, withAndroidManifest, withEntitlementsPlist } = require("expo/config-plugins");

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

// No Android não há pedido de rastreamento a esperar, e o SDK tenta registrar a
// instalação logo que o app abre, antes de o JavaScript rodar. Se ele ainda não
// estiver ligado nessa hora, o registro falha e a Meta não conta a instalação.
// Por isso, só no Android, o SDK liga sozinho e já pode ler o ID de publicidade.
const withMetaAndroid = (config) =>
  withAndroidManifest(config, (manifest) => {
    const { addMetaDataItemToMainApplication, getMainApplicationOrThrow } = AndroidConfig.Manifest;
    const application = getMainApplicationOrThrow(manifest.modResults);
    addMetaDataItemToMainApplication(application, "com.facebook.sdk.AutoInitEnabled", "true");
    addMetaDataItemToMainApplication(application, "com.facebook.sdk.AdvertiserIDCollectionEnabled", "true");
    return manifest;
  });

const withMeta = (config) => {
  const appID = process.env.EXPO_PUBLIC_META_APP_ID;
  const clientToken = process.env.EXPO_PUBLIC_META_CLIENT_TOKEN;
  if (!appID || !clientToken) return config;
  return {
    ...config,
    plugins: [
      ...config.plugins,
      // Antes do plugin da Meta: os ajustes do manifesto rodam na ordem inversa,
      // então este é aplicado por último e prevalece.
      withMetaAndroid,
      [
        "react-native-fbsdk-next",
        {
          appID,
          clientToken,
          displayName: config.name,
          scheme: `fb${appID}`,
          // No iOS, o app liga o SDK em src/lib/meta.ts, depois do pedido de rastreamento.
          // No Android, withMetaAndroid troca estes dois valores para "true".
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

// Notificações no Android dependem do arquivo do Firebase (google-services.json,
// baixado do console do Firebase e guardado nesta pasta). Sem ele o build sai
// normalmente, só que o Android não recebe notificações.
const withFirebase = (config) =>
  fs.existsSync(path.join(__dirname, "google-services.json"))
    ? { ...config, android: { ...config.android, googleServicesFile: "./google-services.json" } }
    : config;

module.exports = ({ config: base }) => {
  const config = withFirebase(withMeta(base));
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
