import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { supabase } from "@/lib/supabase";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Tela 02 (Entrar). Só e-mail e senha: Apple e Google dependem de credenciais
// que ainda não existem, e a recuperação de senha não foi desenhada.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailError = touched && !EMAIL.test(email.trim()) ? "Digite um e-mail válido." : null;
  const passwordError = touched && password.length === 0 ? "Digite a sua senha." : null;

  const submit = async () => {
    setTouched(true);
    setError(null);
    if (!EMAIL.test(email.trim()) || password.length === 0) return;
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (!signInError) {
      // Com perfil, o app abre sozinho. Sem perfil, a tela inicial continua o onboarding.
      router.dismissTo("/");
      return;
    }
    // Mensagem genérica: não revela se o e-mail tem conta.
    setError(
      signInError.status === 429
        ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
        : signInError.status === undefined
          ? "Sem conexão. Verifique a internet e tente de novo."
          : "E-mail ou senha incorretos.",
    );
  };

  return (
    <Screen leading="back" onLeading={() => router.back()}>
      <Text style={[typography.wordmark, { color: color.brand.primary }]}>vesto.</Text>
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
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button testID="login-submit" label="Entrar" onPress={submit} loading={busy} />
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 4, marginTop: 12 }}>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Ainda não tem conta?</Text>
        <Button variant="text" label="Começar" onPress={() => router.dismissTo("/")} />
      </View>
    </Screen>
  );
}
