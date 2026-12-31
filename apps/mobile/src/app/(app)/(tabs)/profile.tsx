import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { STYLES, STYLE_LABELS } from "@vesto/domain";
import { deleteAccount, useGenerationUsage, usePlanUsage, useItems, useLooks, usePreviewUsage, useReferences, useTryonProfile } from "@/lib/api";
import { useMyReferral } from "@/lib/referral";
import { STORE_NAME, openStoreReviewPage } from "@/lib/review";
import { useSession } from "@/lib/session";
import { useStoredSteps } from "@/lib/first-steps";
import { FeedbackSheet } from "@/ui/feedback";
import { ProgressBar, Tag } from "@/ui/forms";
import { Button, Card, InfoBox, Row, Screen } from "@/ui/kit";
import { Avatar, PremiumCard, PremiumTag } from "@/ui/premium";
import { Tip } from "@/ui/first-steps";
import { color, radius, typography } from "@/ui/theme";
import { Private } from "@/ui/private";

// Tela 26 (Perfil).

export default function Profile() {
  const { email, profile, signOut } = useSession();
  const items = useItems();
  const looks = useLooks();
  const generations = useGenerationUsage();
  const previews = usePreviewUsage();
  const tryon = useTryonProfile();
  const references = useReferences();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState(false);

  const itemCount = items.data?.filter((i) => i.status === "READY").length ?? 0;
  const lookCount = looks.data?.filter((l) => !l.dismissed_at).length ?? 0;
  const referenceCount = references.data?.length ?? 0;
  const primary = profile?.primary_desired ?? null;
  const next = profile
    ? STYLES.filter((s) => s !== primary && (profile.style_desired[s] ?? 0) > 0)
        .sort((a, b) => profile.style_desired[b]! - profile.style_desired[a]!)
        .slice(0, 2)
    : [];

  const { reopen } = useStoredSteps();
  const referral = useMyReferral();
  const plan = usePlanUsage();
  const premium = plan.data?.plan === "PREMIUM";
  const itemLimit = plan.data?.limits.items ?? null;

  const confirmDelete = () =>
    Alert.alert(
      "Excluir conta e fotos?",
      "Seu guarda-roupa, looks, referências, foto do provador e a própria conta são apagados agora. Não dá para desfazer.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir tudo",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            setError(null);
            try {
              await deleteAccount();
              await signOut();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Não foi possível excluir a conta.");
              setDeleting(false);
            }
          },
        },
      ],
    );

  return (
    <Screen>
      <View style={styles.header}>
        <Avatar letter={(profile?.first_name ?? email ?? "V").charAt(0).toUpperCase()} premium={premium} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Private style={{ flexShrink: 1 }}>
              <Text testID="profile-name" numberOfLines={1} style={[typography.headingMd, { color: color.text.primary }]}>
                {profile?.first_name ?? "Seu perfil"}
              </Text>
            </Private>
            {plan.data && (premium ? <PremiumTag /> : <Tag label="Grátis" />)}
          </View>
          <Private>
            <Text testID="profile-email" numberOfLines={1} style={[typography.bodySm, { color: color.text.secondary }]}>
              {email ?? "Conta de teste"}
            </Text>
          </Private>
        </View>
      </View>

      <Tip id="profile" title="Aqui você ajusta o seu gosto">
        O teste de estilo, as referências e as preferências desta tela mudam as próximas sugestões. Suas fotos e seus dados também se apagam por aqui.
      </Tip>

      <PremiumCard />

      <View style={styles.dna}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.overline, { color: color.text.onPrimaryMuted }]}>DNA de estilo</Text>
          <Text testID="profile-dna" style={[typography.titleSection, { color: color.text.onPrimary, fontSize: 18 }]}>
            {primary ? STYLE_LABELS[primary] : "Ainda inconclusivo"}
          </Text>
          {next.length > 0 && (
            <Text style={[typography.bodySm, { color: color.text.onPrimaryMuted }]}>
              {next.map((s) => `${STYLE_LABELS[s]} ${Math.round(profile!.style_desired[s]! * 100)}%`).join(" · ")}
            </Text>
          )}
        </View>
        <Pressable testID="profile-dna-view" accessibilityRole="button" accessibilityLabel="Ver DNA de estilo" onPress={() => router.push("/dna")} style={styles.dnaButton}>
          <Text style={[typography.button, { color: color.text.primary, fontSize: 15 }]}>Ver</Text>
        </Pressable>
      </View>

      {/* No Premium o uso do mês fica dentro do cartão do assinante. */}
      {!premium && (
      <Card style={{ paddingVertical: 16, gap: 14 }}>
        <Text style={[typography.titleSection, { color: color.text.primary }]}>Seu uso</Text>
        {itemLimit === null ? (
          // Sem limite de peças, só a contagem.
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={[typography.bodyMd, { color: color.text.primary }]}>Peças</Text>
            <Text testID="profile-items" style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>
              {itemCount}
            </Text>
          </View>
        ) : (
          <Usage label="Peças" used={itemCount} limit={itemLimit} />
        )}
        {generations.data && <Usage label="Gerações neste mês" used={generations.data.used} limit={generations.data.limit} />}
        {previews.data && (
          <Usage label={premium ? "Prévias neste mês" : "Prévias para experimentar"} used={previews.data.used} limit={previews.data.limit} />
        )}
        {previews.data && previews.data.credits > 0 && (
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>Créditos do provador: {previews.data.credits}</Text>
        )}
      </Card>
      )}

      <Card>
        {/* Com o plano carregado, o cartão do topo leva aos planos; sem ele (sem conexão), fica este atalho. */}
        {!plan.data && <Row testID="profile-plan" label="Planos e assinatura" value="" onPress={() => router.push("/plans")} />}
        <Private>
          <Row testID="profile-edit-name" label="Nome" value={profile?.first_name ?? "Adicionar"} onPress={() => router.push("/profile/name")} />
        </Private>
        <Row testID="profile-goal" label="Objetivo e rotina" value="" onPress={() => router.push("/profile/goal")} />
        <Row testID="profile-preferences" label="Preferências e restrições" value="" onPress={() => router.push("/profile/preferences")} />
        <Row
          testID="profile-references"
          label="Referências de estilo"
          value={referenceCount === 0 ? "" : `${referenceCount} ${referenceCount === 1 ? "imagem" : "imagens"}`}
          onPress={() => router.push("/references")}
        />
        <Row
          testID="profile-tryon"
          label="Medidas e foto do provador"
          value={tryon.data?.photo_path ? "Foto enviada" : ""}
          onPress={() => router.push("/tryon/manage")}
        />
        <Row testID="profile-looks" label="Meus looks" value={`${lookCount} ${lookCount === 1 ? "salvo" : "salvos"}`} onPress={() => router.push("/looks")} />
        <Row testID="profile-referral" label="Código de indicação" value={referral.data ?? (referral.isSuccess ? "Adicionar" : "")} onPress={() => router.push("/profile/referral")} />
        <Row testID="profile-privacy" label="Privacidade e meus dados" value="" onPress={() => router.push("/profile/privacy")} />
        <Row testID="profile-tour" label="Rever os primeiros passos" value="" onPress={() => {
          reopen();
          router.navigate("/");
        }} />
      </Card>

      <Text style={[typography.overline, { color: color.text.secondary }]}>Ajude o Vestory</Text>
      <Card>
        <Row
          testID="profile-rate"
          label={`Avaliar ${STORE_NAME}`}
          value=""
          onPress={() => void openStoreReviewPage().catch((e: Error) => Alert.alert("Avaliar o Vestory", e.message))}
        />
        <Row testID="profile-feedback" label="Enviar uma sugestão" value="" onPress={() => setFeedback(true)} />
      </Card>

      <Card>
        <Pressable testID="profile-delete" accessibilityRole="button" disabled={deleting} onPress={confirmDelete} style={styles.destructive}>
          <Text style={[typography.bodyLg, { color: color.feedback.error, fontFamily: typography.titleSection.fontFamily }]}>
            {deleting ? "Excluindo…" : "Excluir conta e fotos"}
          </Text>
        </Pressable>
      </Card>
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button variant="text" testID="profile-signout" label="Sair" onPress={() => void signOut()} disabled={deleting} />
      <FeedbackSheet visible={feedback} onClose={() => setFeedback(false)} />
    </Screen>
  );
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <View style={{ gap: 6 }} accessibilityLabel={`${label}: ${used} de ${limit}`}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={[typography.bodyMd, { color: color.text.primary }]}>{label}</Text>
        <Text style={[typography.bodyMd, { color: color.text.primary, fontFamily: typography.titleSection.fontFamily }]}>
          {used} de {limit}
        </Text>
      </View>
      <ProgressBar value={used / limit} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  dna: { backgroundColor: color.brand.primary, borderRadius: radius.card, padding: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  dnaButton: { minHeight: 44, minWidth: 56, paddingHorizontal: 14, borderRadius: radius.segment, backgroundColor: color.background.primary, alignItems: "center", justifyContent: "center" },
  destructive: { minHeight: 46, justifyContent: "center" },
});
