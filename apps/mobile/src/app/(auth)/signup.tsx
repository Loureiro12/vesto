import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Linking, Text } from "react-native";
import { landOnWardrobe } from "@/lib/landing";
import { completeAnswers, useOnboarding } from "@/lib/onboarding-store";
import { profileKey, saveProfile } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { StepShell } from "@/features/onboarding";
import { TextField } from "@/ui/forms";
import { Button, InfoBox } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Tela 09 (Criar conta, etapa 8). Cria a conta e sincroniza as respostas que
// estavam só no aparelho. Se a sincronização falhar, as respostas continuam
// guardadas e a tela inicial tenta de novo.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;

export default function Signup() {
  const client = useQueryClient();
  const draft = useOnboarding();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState(false);

  const emailError = touched && !EMAIL.test(email.trim()) ? "Digite um e-mail válido." : null;
  const passwordError = touched && password.length < 8 ? "A senha precisa ter pelo menos 8 caracteres." : null;

  const submit = async () => {
    setTouched(true);
    setError(null);
    const answers = completeAnswers(draft);
    if (!EMAIL.test(email.trim()) || password.length < 8) return;
    if (!answers) {
      setError("Falta concluir o teste de estilo. Volte e responda as etapas anteriores.");
      return;
    }
    setBusy(true);
    try {
      // Instalações antigas do beta têm uma sessão anônima: ela vira a conta,
      // e o guarda-roupa já cadastrado é mantido.
      const { data: current } = await supabase.auth.getSession();
      const anonymous = current.session?.user.is_anonymous === true;
      const result = anonymous
        ? await supabase.auth.updateUser({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) {
        const status = result.error.status;
        setError(
          status === undefined
            ? "Sem conexão. Verifique a internet e tente de novo."
            : status === 429
              ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
              : result.error.code === "user_already_exists" || result.error.code === "email_exists"
                ? "Já existe uma conta com este e-mail. Toque em \"Já tenho conta\" para entrar."
                : result.error.code === "weak_password"
                  ? "Escolha uma senha mais forte."
                  : "Não foi possível criar a conta. Tente de novo.",
        );
        return;
      }
      const { data: after } = await supabase.auth.getSession();
      if (!after.session) {
        // Projeto com confirmação de e-mail ligada: só há sessão depois do link.
        setConfirmSent(true);
        return;
      }
      landOnWardrobe();
      try {
        await saveProfile(answers);
      } catch {
        // A tela inicial refaz a sincronização com as respostas locais.
      }
      await client.invalidateQueries({ queryKey: profileKey });
      router.dismissTo("/");
    } finally {
      setBusy(false);
    }
  };

  if (confirmSent) {
    return (
      <StepShell
        step={8}
        title="Confirme o seu e-mail"
        subtitle={`Enviamos um link para ${email.trim()}. Depois de confirmar, entre com o e-mail e a senha. Suas respostas ficam guardadas neste aparelho.`}
        footer={<Button label="Já confirmei, quero entrar" onPress={() => router.replace("/login")} />}
      >
        {null}
      </StepShell>
    );
  }

  return (
    <StepShell
      step={8}
      title="Salve seu DNA de estilo"
      subtitle="Crie sua conta para guardar o diagnóstico e começar a cadastrar suas roupas."
      footer={
        <>
          {error && <InfoBox tone="error">{error}</InfoBox>}
          <Button testID="signup-submit" label="Criar conta" onPress={submit} loading={busy} />
          <Button variant="text" label="Já tenho conta" onPress={() => router.push("/login")} disabled={busy} />
        </>
      }
    >
      <TextField
        testID="signup-email"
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
        testID="signup-password"
        label="Senha"
        value={password}
        onChangeText={setPassword}
        placeholder="Mínimo de 8 caracteres"
        secureTextEntry
        autoComplete="new-password"
        // No simulador, a sugestão de senha forte do iOS cobre o campo e impede
        // a digitação (não há chaves do iCloud). Em desenvolvimento ela fica desligada.
        textContentType={__DEV__ ? "oneTimeCode" : "newPassword"}
        error={passwordError}
      />
      <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
        Ao criar a conta você aceita os{" "}
        <Text
          accessibilityRole={TERMS_URL ? "link" : undefined}
          onPress={TERMS_URL ? () => void Linking.openURL(TERMS_URL) : undefined}
          style={{ color: color.text.primary, textDecorationLine: TERMS_URL ? "underline" : "none", fontFamily: typography.tag.fontFamily }}
        >
          Termos de uso
        </Text>{" "}
        e a{" "}
        <Text
          accessibilityRole={PRIVACY_URL ? "link" : undefined}
          onPress={PRIVACY_URL ? () => void Linking.openURL(PRIVACY_URL) : undefined}
          style={{ color: color.text.primary, textDecorationLine: PRIVACY_URL ? "underline" : "none", fontFamily: typography.tag.fontFamily }}
        >
          Política de privacidade
        </Text>
        . Suas fotos são privadas.
      </Text>
    </StepShell>
  );
}
