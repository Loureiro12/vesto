import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { CODE_LENGTH, authMessage } from "@/lib/auth";
import { useFinishAuth } from "@/lib/finish-auth";
import { supabase } from "@/lib/supabase";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";
import { Private } from "@/ui/private";

// Verificação de e-mail: o cadastro só abre sessão depois do código de 6
// dígitos enviado por e-mail. Sem link, para não depender de abrir o app pelo
// navegador.

const RESEND_SECONDS = 60;

export default function VerifyEmail() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const finish = useFinishAuth();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const submit = async () => {
    if (code.length !== CODE_LENGTH) return setError(`Digite os ${CODE_LENGTH} números do código.`);
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: "signup" });
    if (verifyError) {
      setBusy(false);
      setError(authMessage(verifyError, "Não foi possível confirmar o e-mail. Tente de novo."));
      return;
    }
    await finish();
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email });
    setResending(false);
    if (resendError) return setError(authMessage(resendError, "Não foi possível reenviar o código."));
    setNotice("Enviamos um código novo. O anterior deixou de valer.");
    setWait(RESEND_SECONDS);
  };

  return (
    <Screen title="Confirme o seu e-mail" leading="back" onLeading={() => router.back()}>
      <Private>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
          Enviamos um código de {CODE_LENGTH} números para{" "}
          <Text testID="verify-email-address" style={{ color: color.text.primary, fontFamily: typography.titleSection.fontFamily }}>
            {email}
          </Text>
          . Digite-o abaixo para concluir o cadastro.
        </Text>
      </Private>
      <TextField
        testID="verify-code"
        label="Código"
        value={code}
        onChangeText={(text) => {
          setError(null);
          setCode(text.replace(/\D/g, "").slice(0, CODE_LENGTH));
        }}
        placeholder="000000"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={CODE_LENGTH}
        error={error}
      />
      {notice && <InfoBox>{notice}</InfoBox>}
      <Button testID="verify-submit" label="Confirmar" onPress={submit} loading={busy} disabled={resending} />
      <Button
        variant="text"
        testID="verify-resend"
        label={wait > 0 ? `Reenviar código em ${wait} s` : "Reenviar código"}
        onPress={resend}
        loading={resending}
        disabled={wait > 0 || busy}
      />
      <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
        Não chegou? Confira a caixa de spam. Se você já tinha conta com este e-mail, volte e use "Já tenho conta".
      </Text>
    </Screen>
  );
}
