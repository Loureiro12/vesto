import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Alert, Linking, Text } from "react-native";
import { aiConsentKey, ensureAiConsent, readAiConsent, saveAiConsent } from "@/lib/ai-consent";
import { useWeather } from "@/lib/weather";
import { useTryonProfile } from "@/lib/api";
import { Button, Card, InfoBox, Row, Screen } from "@/ui/kit";
import { color, typography } from "@/ui/theme";

// "Privacidade e meus dados". A tela não foi desenhada no handoff; esta versão
// explica o que é guardado e para onde as fotos vão. Exportação de dados fica
// para depois.

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;

export default function Privacy() {
  const tryon = useTryonProfile();
  const weather = useWeather();
  const location =
    weather.status === "prompt" ? "Não ativada" : weather.status === "denied" ? "Negada" : weather.status === "loading" ? "…" : "Ativada";
  const consent = tryon.data?.consent_at ? new Date(tryon.data.consent_at).toLocaleDateString("pt-BR") : null;
  const ai = useQuery({ queryKey: aiConsentKey, queryFn: readAiConsent });
  const warn = () => Alert.alert("Uso de IA", "Não foi possível salvar. Verifique a conexão e tente de novo.");
  const changeAi = () => {
    if (!ai.data) return void ensureAiConsent().catch(warn);
    Alert.alert("Retirar a permissão?", "O app deixa de enviar dados para IA. Analisar fotos, criar looks, gerar prévias e avaliar desejos param de funcionar até você autorizar de novo.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Retirar", style: "destructive", onPress: () => void saveAiConsent(false).catch(warn) },
    ]);
  };
  return (
    <Screen title="Privacidade" leading="back" onLeading={() => router.back()}>
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        Suas fotos ficam em armazenamento privado: só a sua conta consegue abri-las.
      </Text>
      <Card>
        <Row
          testID="privacy-ai"
          label="Envio de dados para IA"
          value={ai.isPending ? "…" : ai.data ? "Autorizado" : "Não autorizado"}
          onPress={changeAi}
        />
        <Row label="Fotos das peças" value="Analisadas por IA" />
        <Row label="Referências de estilo" value="Só as roupas" />
        <Row label="Foto do provador" value={consent ? `Autorizada em ${consent}` : "Não enviada"} />
        <Row
          last
          testID="privacy-location"
          label="Localização"
          value={location}
          onPress={weather.status === "prompt" ? () => void weather.enable() : () => void Linking.openSettings()}
        />
      </Card>
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        A localização é opcional e serve só para mostrar a temperatura. Ela é arredondada (cerca de 11 km) antes de ser enviada ao serviço de clima Open-Meteo e não fica guardada. Para desligar, use os ajustes do sistema.
      </Text>
      <InfoBox>
        Para identificar as peças, analisar as referências, conferir a foto do provador e montar os looks, as imagens são enviadas à Anthropic. Para gerar a prévia do provador, a sua foto de corpo inteiro e as fotos das peças são enviadas ao Google.
      </InfoBox>
      <Button variant="secondary" label="Gerenciar a foto do provador" onPress={() => router.push("/tryon/manage")} />
      {PRIVACY_URL && <Button variant="text" label="Política de privacidade" onPress={() => void Linking.openURL(PRIVACY_URL)} />}
      {TERMS_URL && <Button variant="text" label="Termos de uso" onPress={() => void Linking.openURL(TERMS_URL)} />}
      <Text style={[typography.bodySm, { color: color.text.secondary }]}>
        Para apagar tudo, use "Excluir conta e fotos" no perfil. A exclusão é imediata.
      </Text>
    </Screen>
  );
}
