import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { completeAnswers, useOnboarding } from "@/lib/onboarding-store";
import { QUIZ_ASSETS } from "@/lib/quiz-assets";
import { profileKey, saveProfile, useSession } from "@/lib/session";
import { Button, Centered, InfoBox } from "@/ui/kit";
import { color, radius, space, typography } from "@/ui/theme";

// Tela 01 (Boas-vindas). Quem já tem sessão mas ainda não tem perfil cai aqui
// também: se as respostas do onboarding estão no aparelho, elas são
// sincronizadas; senão, o onboarding começa.

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { status, signOut } = useSession();
  const draft = useOnboarding();
  const client = useQueryClient();
  const answers = completeAnswers(draft);
  const signedIn = status === "needsOnboarding";
  const [syncError, setSyncError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const shouldSync = signedIn && answers !== null;

  useEffect(() => {
    if (!shouldSync || !answers) return;
    let cancelled = false;
    setSyncError(null);
    saveProfile(answers, draft.name).then(
      () => client.invalidateQueries({ queryKey: profileKey }),
      (e) => !cancelled && setSyncError(e instanceof Error ? e.message : "Erro ao salvar."),
    );
    return () => {
      cancelled = true;
    };
    // `answers` é recriado a cada render; a sincronização depende só de existir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldSync, attempt, client]);

  if (shouldSync) {
    return (
      <Centered>
        {syncError ? (
          <>
            <Text style={[typography.headingSm, { color: color.text.primary, textAlign: "center" }]}>Não conseguimos salvar o seu perfil</Text>
            <Text style={[typography.bodyMd, { color: color.text.secondary, textAlign: "center" }]}>
              Suas respostas continuam guardadas neste aparelho. Você não precisa refazer o teste.
            </Text>
            <Button label="Tentar de novo" onPress={() => setAttempt((n) => n + 1)} style={{ alignSelf: "stretch" }} />
          </>
        ) : (
          <>
            <ActivityIndicator color={color.brand.primary} />
            <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Salvando o seu DNA de estilo</Text>
          </>
        )}
      </Centered>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.background.primary, paddingTop: insets.top + 24, paddingHorizontal: space.screenX }}>
      <Text accessibilityRole="header" style={[typography.wordmark, { color: color.brand.primary }]}>vestory.</Text>
      <View style={styles.collage} accessible={false} importantForAccessibility="no-hide-descendants">
        <Image source={QUIZ_ASSETS["OLD_MONEY-5"]} contentFit="cover" style={styles.block} />
        <View style={{ flex: 1, gap: 12 }}>
          {/* Nos blocos deitados o recorte sobe um pouco, para mostrar a parte de cima do look. */}
          <Image source={QUIZ_ASSETS["WORKWEAR-3"]} contentFit="cover" contentPosition={CROP} style={styles.block} />
          <Image source={QUIZ_ASSETS["CLASSIC_FORMAL-2"]} contentFit="cover" contentPosition={CROP} style={styles.block} />
        </View>
      </View>
      <Text style={[typography.headingXl, { color: color.text.primary, fontSize: 32, lineHeight: 38 }]}>
        Seu estilo tem história.
      </Text>
      <Text style={[typography.bodyLg, { color: color.text.secondary, marginTop: 10 }]}>
        Descubra seu estilo, monte looks com as roupas que você já tem e acompanhe sua evolução, peça a peça.
      </Text>
      <View style={{ flex: 1 }} />
      <View style={{ gap: 8, paddingBottom: Math.max(insets.bottom, space.screenBottom) }}>
        {signedIn && <InfoBox>Falta só descobrir o seu estilo para liberar o app.</InfoBox>}
        <Button testID="start-onboarding" label="Descobrir meu estilo" onPress={() => router.push("/onboarding/goal")} />
        <Text style={[typography.bodySm, { color: color.text.secondary, textAlign: "center" }]}>
          Leva de 2 a 4 minutos.{signedIn ? "" : " Sem cadastro para começar."}
        </Text>
        {signedIn ? (
          <Button variant="text" label="Sair" onPress={() => void signOut()} />
        ) : (
          <Button variant="text" testID="go-login" label="Já tenho conta" onPress={() => router.push("/login")} />
        )}
      </View>
    </View>
  );
}

const CROP = { left: "50%", top: "30%" } as const;

const styles = StyleSheet.create({
  collage: { flexDirection: "row", gap: 12, height: 250, marginVertical: 28 },
  block: { flex: 1, borderRadius: radius.cardLg, backgroundColor: color.surface.placeholder },
});
