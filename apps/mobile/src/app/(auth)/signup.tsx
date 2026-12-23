import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text } from "react-native";
import { EMAIL_PATTERN as EMAIL, authMessage } from "@/lib/auth";
import { useFinishAuth } from "@/lib/finish-auth";
import { NAME_MAX_LENGTH, normalizeName, suggestEmail } from "@vesto/domain";
import { completeAnswers, updateOnboarding, useOnboarding } from "@/lib/onboarding-store";
import { REFERRAL_MAX_LENGTH, getPendingReferral, installReferrerReady, normalizeReferralCode, referralCodeValid, setPendingReferral } from "@/lib/referral";
import { supabase } from "@/lib/supabase";
import { StepShell } from "@/features/onboarding";
import { TextField } from "@/ui/forms";
import { Button, InfoBox } from "@/ui/kit";
import { Private } from "@/ui/private";
import { SocialButtons } from "@/ui/social";
import { color, radius, typography } from "@/ui/theme";

// Tela 09 (Criar conta, etapa 8). Abre só com o e-mail e os logins sociais; os
// campos de nome e senha aparecem depois que o e-mail é informado. Cria a
// conta, confirma o e-mail por código e sincroniza as respostas que estavam só
// no aparelho. Se a sincronização falhar, as respostas continuam guardadas e a
// tela inicial tenta de novo.

const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;

export default function Signup() {
  const finish = useFinishAuth();
  const draft = useOnboarding();
  const [name, setName] = useState(draft.name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // "email": só o e-mail e os logins sociais. "details": nome e senha.
  const [stage, setStage] = useState<"email" | "details">("email");
  // Código de indicação, opcional. Fica guardado no aparelho e é vinculado à
  // conta depois do login, seja por e-mail, Apple ou Google. Se o app foi
  // instalado pelo link de um parceiro (Android), o campo já vem preenchido.
  const [referral, setReferral] = useState("");
  const [referralOpen, setReferralOpen] = useState(false);
  const [referralError, setReferralError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void installReferrerReady.then(getPendingReferral).then((pending) => {
      if (cancelled || !pending) return;
      setReferral(pending.code);
      setReferralOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const changeReferral = (text: string) => {
    const code = normalizeReferralCode(text);
    setReferral(code);
    setReferralError(null);
    void setPendingReferral(code, "CODE");
  };
  const [emailTouched, setEmailTouched] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Último e-mail para o qual um código foi enviado nesta tela.
  const sentTo = useRef<string | null>(null);

  const nameError = touched && !normalizeName(name) ? "Digite como podemos te chamar." : null;
  const emailError = (touched || emailTouched) && !EMAIL.test(email.trim()) ? "Digite um e-mail válido." : null;
  // Domínio que parece erro de digitação ("gmial.com"): sugere, sem bloquear.
  const suggestion = EMAIL.test(email.trim()) ? suggestEmail(email) : null;
  const passwordError = touched && password.length < 8 ? "A senha precisa ter pelo menos 8 caracteres." : null;

  const proceed = () => {
    setEmailTouched(true);
    setError(null);
    if (EMAIL.test(email.trim())) setStage("details");
  };

  const submit = async () => {
    setTouched(true);
    setError(null);
    const answers = completeAnswers(draft);
    if (!normalizeName(name) || !EMAIL.test(email.trim()) || password.length < 8) return;
    // Fica no aparelho até a conta existir, como as outras respostas.
    updateOnboarding({ name: normalizeName(name)! });
    if (!answers) {
      setError("Falta concluir o teste de estilo. Volte e responda as etapas anteriores.");
      return;
    }
    setBusy(true);
    try {
      if (referral) {
        // Um código errado não impede a conta: a pessoa corrige ou apaga o campo.
        const valid = await referralCodeValid(referral).catch(() => true);
        if (!valid) {
          setReferralError("Código não encontrado. Confira ou deixe em branco.");
          return;
        }
      }
      // Instalações antigas do beta tinham uma sessão anônima, que não pode
      // virar conta sem passar pela verificação de e-mail. Ela é descartada.
      const { data: current } = await supabase.auth.getSession();
      if (current.session?.user.is_anonymous) await supabase.auth.signOut({ scope: "local" });

      const result = await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) {
        // Voltou da tela do código e enviou o mesmo e-mail de novo, antes do
        // intervalo entre envios: o código anterior continua valendo.
        if (result.error.code === "over_email_send_rate_limit" && sentTo.current === email.trim()) {
          router.push({ pathname: "/verify-email", params: { email: email.trim() } });
          return;
        }
        setError(authMessage(result.error, "Não foi possível criar a conta. Tente de novo."));
        return;
      }
      if (result.data.session) {
        // Projeto sem confirmação de e-mail: a conta já nasce com sessão.
        await finish();
        return;
      }
      sentTo.current = email.trim();
      router.push({ pathname: "/verify-email", params: { email: email.trim() } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepShell
      step={8}
      title="Salve seu DNA de estilo"
      subtitle="Crie sua conta para guardar o diagnóstico e começar a cadastrar suas roupas."
      footer={
        <>
          {error && <InfoBox tone="error">{error}</InfoBox>}
          {stage === "email" ? (
            <Button testID="signup-continue" label="Continuar com e-mail" onPress={proceed} />
          ) : (
            <Button testID="signup-submit" label="Criar conta" onPress={submit} loading={busy} />
          )}
          <Button variant="text" label="Já tenho conta" onPress={() => router.push("/login")} disabled={busy} />
        </>
      }
    >
      {stage === "email" && <SocialButtons divider="below" onSignedIn={finish} />}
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
        returnKeyType={stage === "email" ? "next" : "default"}
        onSubmitEditing={stage === "email" ? proceed : undefined}
        error={emailError}
      />
      {suggestion && (
        <Private testID="signup-email-suggestion" style={styles.suggestion}>
          <Text style={[typography.bodySm, { color: color.feedback.warningText, flex: 1 }]}>
            Você quis dizer <Text style={{ color: color.text.primary, fontFamily: typography.titleSection.fontFamily }}>{suggestion}</Text>?
          </Text>
          <Pressable
            testID="signup-email-fix"
            accessibilityRole="button"
            accessibilityLabel={`Corrigir o e-mail para ${suggestion}`}
            hitSlop={8}
            onPress={() => setEmail(suggestion)}
            style={({ pressed }) => [styles.fix, pressed && { opacity: 0.8 }]}
          >
            <Text style={[typography.bodySm, { color: color.dark.text, fontFamily: typography.button.fontFamily }]}>Corrigir</Text>
          </Pressable>
        </Private>
      )}
      {stage === "details" && (
        <>
          <TextField
            testID="signup-name"
            label="Nome"
            value={name}
            onChangeText={setName}
            placeholder="Como podemos te chamar?"
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            maxLength={NAME_MAX_LENGTH}
            autoFocus
            error={nameError}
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
        </>
      )}
      {referralOpen ? (
        <TextField
          testID="signup-referral"
          label="Código de indicação (opcional)"
          value={referral}
          onChangeText={changeReferral}
          placeholder="Ex.: JOAO10"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={REFERRAL_MAX_LENGTH}
          error={referralError}
        />
      ) : (
        <Pressable testID="signup-referral-open" accessibilityRole="button" hitSlop={8} onPress={() => setReferralOpen(true)} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Tenho um código de indicação</Text>
        </Pressable>
      )}
      <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
        Ao criar a conta, você confirma que tem 18 anos ou mais e aceita os{" "}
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

const styles = StyleSheet.create({
  // Fica colada ao campo de e-mail, acima do próximo campo.
  suggestion: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: -8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.input, backgroundColor: color.feedback.warningBg },
  fix: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: "center", backgroundColor: color.brand.primary },
});
