import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { EMAIL_PATTERN as EMAIL, authMessage } from "@/lib/auth";
import { useFinishAuth } from "@/lib/finish-auth";
import { supabase } from "@/lib/supabase";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { SocialButtons } from "@/ui/social";
import { color, typography } from "@/ui/theme";

// Tela 02 (Entrar).

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finish = useFinishAuth();

  const emailError = touched && !EMAIL.test(email.trim()) ? "Digite um e-mail válido." : null;
  const passwordError = touched && password.length === 0 ? "Digite a sua senha." : null;

  const submit = async () => {
    setTouched(true);
    setError(null);
    if (!EMAIL.test(email.trim()) || password.length === 0) return;
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!signInError) {
      // Com perfil, o app abre sozinho. Sem perfil, a tela inicial continua o onboarding.
      await finish();
      return;
    }
    setBusy(false);
    if (signInError.code === "email_not_confirmed") {
      // A senha está certa, mas o e-mail nunca foi confirmado: manda um código novo.
      await supabase.auth.resend({ type: "signup", email: email.trim() });
      router.push({ pathname: "/verify-email", params: { email: email.trim() } });
      return;
    }
    // Mensagem genérica: não revela se o e-mail tem conta.
    setError(authMessage(signInError, "E-mail ou senha incorretos."));
  };

  return (
    <Screen leading="back" onLeading={() => router.back()}>
      <Text style={[typography.wordmark, { color: color.brand.primary }]}>vestory.</Text>
      <Text accessibilityRole="header" style={[typography.headingLg, { color: color.text.primary }]}>
        Entrar
      </Text>
      <TextField
        testID="login-email"
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        placeholder="voce@exemplo.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        error={emailError}
      />
      <TextField
        testID="login-password"
        label="Senha"
        value={password}
        onChangeText={setPassword}
        placeholder="Sua senha"
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={passwordError}
        onSubmitEditing={submit}
      />
      <View style={{ alignItems: "flex-end", marginTop: -6 }}>
        <Button
          variant="text"
          testID="login-forgot"
          label="Esqueci minha senha"
          onPress={() => router.push(email.trim() ? { pathname: "/forgot-password", params: { email: email.trim() } } : "/forgot-password")}
        />
      </View>
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button testID="login-submit" label="Entrar" onPress={submit} loading={busy} />
      <SocialButtons divider="above" onSignedIn={finish} />
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 4, marginTop: 12 }}>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Ainda não tem conta?</Text>
        <Button variant="text" label="Começar" onPress={() => router.dismissTo("/")} />
      </View>
    </Screen>
  );
}
