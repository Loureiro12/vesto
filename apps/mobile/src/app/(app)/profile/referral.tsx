import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { REFERRAL_MAX_LENGTH, normalizeReferralCode, redeemReferral, useMyReferral } from "@/lib/referral";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// Código de indicação: quem não informou no cadastro pode informar aqui, uma
// vez só e antes da primeira compra. Depois de vinculado, só aparece.
export default function Referral() {
  const current = useMyReferral();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (normalizeReferralCode(code).length < 4) return setError("Digite o código completo.");
    setBusy(true);
    setError(null);
    try {
      await redeemReferral(code);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar o código.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Código de indicação" leading="back" onLeading={() => router.back()}>
      {current.data ? (
        <>
          <InfoBox>{`O código ${current.data} está vinculado à sua conta.`}</InfoBox>
          <Text style={[typography.bodyMd, { color: color.text.secondary }]}>
            O código não pode ser trocado depois de vinculado.
          </Text>
        </>
      ) : (
        <>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
            Chegou ao Vestory por indicação de alguém? Informe o código que você recebeu. É opcional.
          </Text>
          <TextField
            testID="referral-input"
            label="Código"
            value={code}
            onChangeText={(text) => {
              setError(null);
              setCode(normalizeReferralCode(text));
            }}
            placeholder="Ex.: JOAO10"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={REFERRAL_MAX_LENGTH}
            onSubmitEditing={save}
          />
          {error && <InfoBox tone="error">{error}</InfoBox>}
          <Button testID="referral-save" label="Salvar código" onPress={save} loading={busy} disabled={current.isLoading} />
        </>
      )}
    </Screen>
  );
}
