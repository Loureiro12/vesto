import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { CODE_LENGTH, authMessage } from "@/lib/auth";
import { useFinishAuth } from "@/lib/finish-auth";
import { holdSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Recuperar senha, passo 2: código do e-mail e senha nova. O código abre uma
// sessão, mas o app só segue adiante depois que a senha nova é gravada.

export default function ResetPassword() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const finish = useFinishAuth();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Código já aceito: uma nova tentativa só precisa gravar a senha.
  const [verified, setVerified] = useState(false);

  useEffect(() => () => holdSession(false), []);

  const codeError = touched && !verified && code.length !== CODE_LENGTH ? `Digite os ${CODE_LENGTH} números do código.` : null;
  const passwordError = touched && password.length < 8 ? "A senha precisa ter pelo menos 8 caracteres." : null;

  const submit = async () => {
    setTouched(true);
    setError(null);
    if ((!verified && code.length !== CODE_LENGTH) || password.length < 8) return;
    setBusy(true);
    holdSession(true);
    try {
      if (!verified) {
        const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: "recovery" });
        if (verifyError) {
          holdSession(false);
          setError(authMessage(verifyError, "Não foi possível validar o código. Tente de novo."));
          return;
        }
        setVerified(true);
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(authMessage(updateError, "Não foi possível gravar a senha nova. Tente de novo."));
        return;
      }
      holdSession(false);
      await finish();
    } finally {
      setBusy(false);
    }
  };

  // Sair no meio do caminho descarta a sessão aberta pelo código.
  const leave = async () => {
    if (verified) await supabase.auth.signOut({ scope: "local" });
    holdSession(false);
    router.back();
  };

  return (
    <Screen title="Nova senha" leading="back" onLeading={leave}>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Se houver uma conta com {email}, o código de {CODE_LENGTH} números chega em instantes. Confira também a caixa de spam.
      </Text>
      {!verified && (
        <TextField
          testID="reset-code"
          label="Código"
          value={code}
          onChangeText={(text) => setCode(text.replace(/\D/g, "").slice(0, CODE_LENGTH))}
          placeholder="000000"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={CODE_LENGTH}
          error={codeError}
        />
      )}
      <TextField
        testID="reset-password"
        label="Senha nova"
        value={password}
        onChangeText={setPassword}
        placeholder="Mínimo de 8 caracteres"
        secureTextEntry
        autoComplete="new-password"
        // Mesmo motivo da tela de cadastro: no simulador a sugestão de senha
        // forte do iOS cobre o campo.
        textContentType={__DEV__ ? "oneTimeCode" : "newPassword"}
        error={passwordError}
      />
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button testID="reset-submit" label="Salvar senha nova" onPress={submit} loading={busy} />
    </Screen>
  );
}
