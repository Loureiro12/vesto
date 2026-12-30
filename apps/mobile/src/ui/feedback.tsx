import { useEffect, useState } from "react";
import { Keyboard, Platform, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FEEDBACK_MAX, FEEDBACK_TOPICS, FEEDBACK_TOPIC_LABELS, type FeedbackTopic } from "@vesto/domain";
import { useSendFeedback } from "@/lib/api";
import { Sheet, TextField } from "./forms";
import { Button, Chip, InfoBox } from "./kit";
import { color, typography } from "./theme";

/** Altura do teclado aberto; 0 quando está fechado. */
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event) => setHeight(event.endCoordinates.height));
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return height;
}

/** O que fica fora da rolagem: alça, espaços e o botão de enviar; e o Cancelar, sem teclado. */
const FIXED = 112;
const CANCEL = 70;
/** Altura em que o formulário inteiro cabe sem rolar. */
const COMFORTABLE = 360;

/** "Enviar uma sugestão" (Perfil): recado para a equipe, aberto a todos. As mensagens aparecem no painel. */
export function FeedbackSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const send = useSendFeedback();
  const [topic, setTopic] = useState<FeedbackTopic | null>(null);
  const [message, setMessage] = useState("");
  // Em telas pequenas o teclado tomaria o lugar do botão: ele fica fora da rolagem, e o
  // conteúdo se aperta para o campo continuar à vista enquanto a pessoa escreve.
  const keyboard = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const room = useWindowDimensions().height - insets.top - Math.max(insets.bottom, 24) - keyboard - FIXED - (keyboard ? 0 : CANCEL);
  const compact = keyboard > 0 && room < COMFORTABLE;
  // O que foi escrito só some depois de enviado: fechar sem querer não perde o texto.
  const close = () => {
    if (send.isPending) return;
    if (send.isSuccess) {
      setTopic(null);
      setMessage("");
    }
    send.reset();
    onClose();
  };

  const chips = FEEDBACK_TOPICS.map((value) => (
    <Chip key={value} testID={`feedback-topic-${value}`} label={FEEDBACK_TOPIC_LABELS[value]} selected={topic === value} onPress={() => setTopic(value)} />
  ));

  return (
    <Sheet visible={visible} onClose={close}>
      {send.isSuccess ? (
        <>
          <Text testID="feedback-sent" style={[typography.headingSm, { color: color.text.primary }]}>Mensagem enviada</Text>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Obrigado por ajudar a melhorar o Vestory. A equipe vai ler.</Text>
          <Button testID="feedback-close" label="Fechar" onPress={close} />
        </>
      ) : (
        <>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: room, flexGrow: 0, marginHorizontal: -24 }}
            contentContainerStyle={{ gap: 14, paddingHorizontal: 24 }}
          >
            <View style={{ gap: 4 }}>
              <Text style={[typography.headingSm, { color: color.text.primary }]}>O que podemos melhorar?</Text>
              {!compact && <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Sua mensagem vai direto para a equipe do Vestory.</Text>}
            </View>
            {compact ? (
              <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
                {chips}
              </ScrollView>
            ) : (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{chips}</View>
            )}
            <TextField
              testID="feedback-message"
              label="Sua mensagem"
              placeholder="Conte o que aconteceu ou o que faria falta"
              value={message}
              onChangeText={setMessage}
              maxLength={FEEDBACK_MAX}
              multiline
              textAlignVertical="top"
              style={{ height: compact ? 88 : 120 }}
            />
          </ScrollView>
          {send.isError && <InfoBox tone="error">{send.error.message}</InfoBox>}
          <Button testID="feedback-submit" label="Enviar" disabled={!topic || message.trim().length === 0} loading={send.isPending} onPress={() => topic && send.mutate({ topic, message })} />
          {keyboard === 0 && <Button variant="text" label="Cancelar" onPress={close} disabled={send.isPending} />}
        </>
      )}
    </Sheet>
  );
}
