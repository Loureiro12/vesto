import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { appleAvailable, googleEnabled, signInWithApple, signInWithGoogle, type SocialResult } from "@/lib/auth";
import { InfoBox } from "./kit";
import { color, radius, typography } from "./theme";

/** O "G" oficial, com as cores que as diretrizes de marca do Google exigem. */
function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48" accessible={false}>
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

/**
 * Botões "Continuar com Apple" e "Continuar com Google" (telas 02 e 09). Não
 * renderiza nada quando nenhum provedor está habilitado no build.
 */
export function SocialButtons({ onSignedIn, divider }: { onSignedIn: () => void | Promise<void>; divider: "above" | "below" }) {
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<"apple" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void appleAvailable().then((available) => !cancelled && setApple(available));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!apple && !googleEnabled) return null;

  const run = async (provider: "apple" | "google", signIn: () => Promise<SocialResult>) => {
    setError(null);
    setBusy(provider);
    try {
      const result = await signIn();
      if (result.status === "error") setError(result.message);
      if (result.status === "signedIn") await onSignedIn();
    } finally {
      setBusy(null);
    }
  };

  const line = (
    <View style={styles.divider} accessible={false}>
      <View style={styles.rule} />
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>{divider === "above" ? "ou" : "ou com e-mail"}</Text>
      <View style={styles.rule} />
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      {divider === "above" && line}
      {apple && (
        // Botão oficial da Apple, como as diretrizes de marca exigem.
        <View pointerEvents={busy ? "none" : "auto"} style={busy ? { opacity: 0.5 } : null}>
          <AppleAuthentication.AppleAuthenticationButton
            testID="social-apple"
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={radius.control}
            style={{ height: 54 }}
            onPress={() => run("apple", signInWithApple)}
          />
        </View>
      )}
      {googleEnabled && (
        <Pressable
          testID="social-google"
          accessibilityRole="button"
          accessibilityState={{ disabled: busy !== null, busy: busy === "google" }}
          disabled={busy !== null}
          onPress={() => run("google", signInWithGoogle)}
          style={({ pressed }) => [styles.google, (pressed || busy !== null) && { opacity: 0.6 }]}
        >
          {busy === "google" ? (
            <ActivityIndicator color={color.text.primary} />
          ) : (
            <>
              <GoogleLogo />
              <Text style={[typography.button, { color: color.text.primary }]}>Continuar com Google</Text>
            </>
          )}
        </Pressable>
      )}
      {error && <InfoBox tone="error">{error}</InfoBox>}
      {divider === "below" && line}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: color.border.default },
  google: { height: 54, flexDirection: "row", gap: 10, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.input, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
