import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { EMAIL_PATTERN, authMessage } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Recuperar senha, passo 1: pede o e-mail e envia um código. A resposta é a
// mesma exista ou não uma conta, para não revelar quem está cadastrado.

export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = EMAIL_PATTERN.test(email.trim());

  const submit = async () => {
    setTouched(true);
    setError(null);
    if (!valid) return;
    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim());
    setBusy(false);
    if (resetError) return setError(authMessage(resetError, "Não foi possível enviar o código. Tente de novo."));
    router.push({ pathname: "/reset-password", params: { email: email.trim() } });
  };

  return (
    <Screen title="Esqueci minha senha" leading="back" onLeading={() => router.back()}>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Informe o e-mail da sua conta. Enviamos um código para você escolher uma senha nova.
      </Text>
      <TextField
        testID="forgot-email"
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        placeholder="voce@exemplo.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        error={touched && !valid ? "Digite um e-mail válido." : null}
        onSubmitEditing={submit}
      />
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button testID="forgot-submit" label="Enviar código" onPress={submit} loading={busy} />
    </Screen>
  );
}
