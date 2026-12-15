import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { answerAiConsent, saveAiConsent, useAiConsentPending } from "@/lib/ai-consent";
import { Sheet } from "./forms";
import { Button, InfoBox } from "./kit";
import { color, typography } from "./theme";

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;

function Recipient({ name, children }: { name: string; children: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[typography.titleSection, { color: color.text.primary, fontSize: 16 }]}>{name}</Text>
      <Text style={[typography.bodyMd, { color: color.text.secondary }]}>{children}</Text>
    </View>
  );
}

/** Pedido de permissão antes do primeiro envio. Ao mudar o texto, mude AI_CONSENT_VERSION. */
export function AiConsentSheet() {
  const visible = useAiConsentPending();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decline = () => {
    if (busy) return;
    setError(null);
    answerAiConsent(false);
  };
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveAiConsent(true);
      answerAiConsent(true);
    } catch {
      setError("Não foi possível salvar a sua escolha. Verifique a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={decline}>
      <Text testID="ai-consent-title" style={[typography.headingSm, { color: color.text.primary }]}>Podemos enviar seus dados para IA?</Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        O Vestory usa inteligência artificial de duas empresas para reconhecer peças e montar looks. Elas recebem só o necessário:
      </Text>
      <Recipient name="Anthropic">Fotos de peças e referências, seu perfil de estilo, pedidos de look e lista de desejos.</Recipient>
      <Recipient name="Google">Fotos de peças, para criar a imagem de catálogo.</Recipient>
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        A sua foto de corpo inteiro tem uma autorização à parte. Sem esta permissão, você ainda cadastra peças à mão. Dá para mudar em Perfil, Privacidade.
      </Text>
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <View>
        <Button testID="ai-consent-accept" label="Autorizar" onPress={accept} loading={busy} />
        <Button testID="ai-consent-decline" variant="text" label="Agora não" onPress={decline} disabled={busy} />
        {PRIVACY_URL && <Button variant="text" label="Política de privacidade" onPress={() => void Linking.openURL(PRIVACY_URL)} disabled={busy} />}
      </View>
    </Sheet>
  );
}
