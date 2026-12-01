import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { appleAvailable, googleEnabled, signInWithApple, signInWithGoogle, type SocialResult } from "@/lib/auth";
import { InfoBox } from "./kit";
import { color, radius, typography } from "./theme";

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
            <Text style={[typography.button, { color: color.text.primary }]}>Continuar com Google</Text>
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
  google: { height: 54, borderRadius: radius.control, borderWidth: 1, borderColor: color.border.input, backgroundColor: color.background.surface, alignItems: "center", justifyContent: "center" },
});
