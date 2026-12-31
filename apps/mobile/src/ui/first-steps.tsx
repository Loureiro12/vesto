import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LIMITS, shortPiece, slotsWithoutPieces, thumbnailOf } from "@vesto/domain";
import { useLooks, useSignedUrls } from "@/lib/api";
import { useFirstSteps, useStoredSteps, type TipId } from "@/lib/first-steps";
import { useReadyItems } from "@/lib/wardrobe";
import { Button, Photo } from "./kit";
import { SuggestedPhoto } from "./suggested-piece";
import { color, radius, typography } from "./theme";

// Cartões dos primeiros passos (lib/first-steps.tsx).

/** Marca de feito, em círculo. Vazia, é a tarefa por fazer. */
export function CheckMark({ on, size = 24 }: { on: boolean; size?: number }) {
  return (
    <View style={[styles.check, { width: size, height: size, borderRadius: size / 2 }, on && styles.checkOn]}>
      {on && (
        <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
          <Path d="M5 12.500l4.500 4.500L19 7.500" stroke={color.text.onPrimary} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      )}
    </View>
  );
}

const INVITE_PIECES = ["polo-marinho", "jeans-azul", "tenis-branco"];

/** Quem ainda não tem look: o convite para marcar as peças ou, se já há uma de cada tipo, para montar o look. */
export function FirstLookInvite() {
  const usable = useReadyItems().filter((i) => i.availability === "AVAILABLE");
  const covered = slotsWithoutPieces(usable).length === 0;
  return (
    <View testID="first-look-invite" style={styles.card}>
      <View style={styles.photos} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {INVITE_PIECES.map((id) => (
          <View key={id} style={styles.photo}>
            <SuggestedPhoto id={id} style={styles.photoFill} />
          </View>
        ))}
      </View>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={[typography.headingSm, { color: color.text.primary }]}>
          {covered ? "Seu primeiro look já pode sair" : "Seu primeiro look sai com 3 peças"}
        </Text>
        <Text style={[typography.bodyLg, { color: color.text.secondary }]}>{covered ? "Você já tem uma peça de cada tipo no guarda-roupa." : "Marque uma parte de cima, uma de baixo e um calçado que você tem."}</Text>
      </View>
      <View style={{ gap: 4 }}>
        <Button testID="invite-mark" label={covered ? "Montar meu primeiro look" : "Marcar minhas peças"} onPress={() => router.push("/first-look")} />
        <Button variant="text" testID="invite-photo" label={covered ? "Cadastrar mais peças" : "Prefiro fotografar"} onPress={() => router.push("/capture")} />
      </View>
    </View>
  );
}

function Task({ done, label, count }: { done: boolean; label: string; count?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}${count ? `, ${count}` : ""}. ${done ? "Feito" : "Por fazer"}`} style={styles.task}>
      <CheckMark on={done} />
      <Text style={[typography.bodyLg, { flex: 1, color: done ? color.text.secondary : color.text.primary }, !done && { fontFamily: typography.tag.fontFamily }]}>{label}</Text>
      {count && <Text style={[typography.bodySm, { color: color.text.secondary }]}>{count}</Text>}
    </View>
  );
}

/** Depois do primeiro look: o que falta, com um botão só, o da próxima tarefa. */
export function FirstStepsCard() {
  const { hide } = useStoredSteps();
  const { progress, complete, examples } = useFirstSteps();
  const looks = useLooks().data ?? [];
  // O primeiro look da conta é o mais antigo da lista.
  const first = looks.filter((l) => !l.dismissed_at).at(-1);
  const inFirst = (id: string) => first?.look_items.some((li) => li.item_id === id) ?? false;
  const example = examples.find((i) => inFirst(i.id)) ?? examples[0];
  const urls = useSignedUrls([thumbnailOf(example)]);

  let next: { title: string; detail: string; button: string; photo?: string; onPress: () => void };
  if (complete) {
    next = { title: "Tudo pronto", detail: "O app já conhece as suas roupas.", button: "Concluir", onPress: hide };
  } else if (example) {
    const { noun, by, my } = shortPiece(example.name ?? "peça");
    next = {
      title: `Comece ${by} ${noun}`,
      detail: inFirst(example.id) ? "Está no seu primeiro look" : "Ainda está com a foto de exemplo",
      button: `Fotografar ${my} ${noun}`,
      photo: urls[thumbnailOf(example) ?? ""],
      onPress: () => router.push({ pathname: "/capture", params: { replace: example.id, from: "home" } }),
    };
    if (progress.replaced > 0) next.title = `Agora ${my === "minha" ? "a" : "o"} ${noun}`;
  } else if (progress.replaced < progress.marked) {
    next = { title: "Confira a sua foto", detail: "Falta confirmar o que o app identificou.", button: "Ver pendências", onPress: () => router.push("/pending") };
  } else if (!progress.enough) {
    const missing = LIMITS.activationItems - progress.ready;
    next = {
      title: missing === 1 ? "Falta 1 peça" : `Faltam ${missing} peças`,
      detail: "Com oito, os looks variam e a sua evolução aparece.",
      button: "Cadastrar peças",
      onPress: () => router.push("/capture"),
    };
  } else {
    next = {
      title: "Veja um look em você",
      detail: "Envie uma foto sua e o app mostra como fica.",
      button: "Abrir o provador",
      onPress: () => router.push(first ? `/look/${first.generation_id}?look=${first.id}&view=tryon` : "/looks"),
    };
  }

  return (
    <View testID="first-steps" style={styles.card}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[typography.headingSm, { flex: 1, color: color.text.primary }]}>
          Deixe o app com a sua cara
        </Text>
        <Pressable testID="first-steps-hide" accessibilityRole="button" accessibilityLabel="Fechar esta lista" hitSlop={14} onPress={hide}>
          <Text style={{ fontSize: 24, lineHeight: 26, color: color.text.secondary }}>×</Text>
        </Pressable>
      </View>
      <View style={{ gap: 2 }}>
        <Task done label="Montar o primeiro look" />
        {progress.marked > 0 && (
          <Task done={progress.replaced === progress.marked} label="Trocar os exemplos por fotos suas" count={`${progress.replaced} de ${progress.marked}`} />
        )}
        <Task
          done={progress.enough}
          label={`Chegar a ${LIMITS.activationItems} peças`}
          count={`${Math.min(progress.ready, LIMITS.activationItems)} de ${LIMITS.activationItems}`}
        />
        <Task done={progress.preview} label="Ver um look em você" />
      </View>
      <View style={styles.next}>
        {next.photo && <Photo fit="contain" uri={next.photo} style={styles.nextPhoto} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text testID="first-steps-next" style={[typography.titleSection, { fontSize: 15, color: color.text.primary }]}>{next.title}</Text>
          <Text style={[typography.bodyMd, { color: color.text.secondary }]}>{next.detail}</Text>
        </View>
      </View>
      <Button testID="first-steps-go" label={next.button} onPress={next.onPress} />
    </View>
  );
}

/** Explicação curta de uma tela, só na primeira visita. */
export function Tip({ id, title, children }: { id: TipId; title?: string; children: ReactNode }) {
  const { stored, see } = useStoredSteps();
  if (stored === null || stored.seen.includes(id)) return null;
  return (
    <View testID={`tip-${id}`} style={styles.tip}>
      {title && <Text style={[typography.titleSection, { color: color.text.primary }]}>{title}</Text>}
      <Text style={[typography.bodyMd, { color: color.text.tertiary }]}>{children}</Text>
      <Pressable testID={`tip-${id}-ok`} accessibilityRole="button" hitSlop={10} onPress={() => see(id)} style={styles.tipOk}>
        <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>Entendi</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.surface.selected, borderRadius: radius.cardLg, padding: 18, gap: 14 },
  check: { borderWidth: 2, borderColor: color.brand.secondary, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: color.brand.primary, borderColor: color.brand.primary },
  photos: { flexDirection: "row", gap: 8 },
  photo: { flex: 1, height: 116, padding: 8, borderRadius: radius.card, borderWidth: 2, borderStyle: "dashed", borderColor: color.brand.secondary, backgroundColor: color.background.surface },
  photoFill: { flex: 1, opacity: 0.8 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  task: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 12 },
  next: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.control, backgroundColor: color.background.surface },
  nextPhoto: { width: 60, height: 60, borderRadius: 10, backgroundColor: color.background.surface },
  tip: { gap: 6, padding: 16, borderRadius: radius.card, backgroundColor: color.surface.selected },
  tipOk: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
});
