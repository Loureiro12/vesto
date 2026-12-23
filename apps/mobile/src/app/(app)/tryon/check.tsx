import { File } from "expo-file-system";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import type { PhotoCheck } from "@vesto/domain";
import { checkTryonPhoto, useConfirmTryonPhoto } from "@/lib/api";
import { getTryonPhoto } from "@/lib/tryon-photo";
import { normalize } from "@/lib/upload";
import { Button, Card, InfoBox, Photo, Row, Screen } from "@/ui/kit";
import { color, radius } from "@/ui/theme";

// Tela 29 (Provador: conferir foto). A verificação roda no backend; se
// reprovar, mostra o motivo e não deixa usar a foto.

type State = { phase: "checking" } | { phase: "done"; check: PhotoCheck } | { phase: "error"; message: string };

const CHECKS: { key: "fullBody" | "lighting" | "singlePerson"; label: string }[] = [
  { key: "fullBody", label: "Corpo inteiro visível" },
  { key: "lighting", label: "Iluminação" },
  { key: "singlePerson", label: "Uma pessoa na foto" },
];

export default function TryonCheck() {
  const params = useLocalSearchParams<{ lookId?: string; generationId?: string }>();
  const [photo] = useState(getTryonPhoto);
  const [state, setState] = useState<State>({ phase: "checking" });
  const [attempt, setAttempt] = useState(0);
  const confirm = useConfirmTryonPhoto();

  useEffect(() => {
    if (!photo) return;
    let cancelled = false;
    setState({ phase: "checking" });
    (async () => {
      // Erro daqui é do sistema, em inglês e técnico: o usuário vê outra frase.
      const bytes = await normalize(photo)
        .then((uri) => new File(uri).arrayBuffer())
        .catch(() => {
          throw new Error("Não conseguimos abrir essa foto. Tire outra ou escolha uma da galeria.");
        });
      return checkTryonPhoto(bytes, photo.filename ?? undefined);
    })().then(
      (check) => !cancelled && setState({ phase: "done", check }),
      (e) => !cancelled && setState({ phase: "error", message: e instanceof Error ? e.message : "Não conseguimos conferir a foto." }),
    );
    return () => {
      cancelled = true;
    };
  }, [photo, attempt]);

  const use = () =>
    confirm.mutate(undefined, {
      onSuccess: () => {
        // Veio de um look: volta para ele já gerando a prévia.
        if (params.generationId && params.lookId) {
          router.dismissTo(`/look/${params.generationId}?look=${params.lookId}&view=tryon&autogen=1`);
        } else {
          router.dismissTo("/tryon/manage");
        }
      },
    });

  // O sistema pode encerrar o app em segundo plano e reabrir direto aqui.
  if (!photo) return <Redirect href={{ pathname: "/tryon/photo", params }} />;

  const check = state.phase === "done" ? state.check : null;

  return (
    <Screen
      title="A foto ficou boa?"
      leading="back"
      onLeading={() => router.back()}
      footer={
        <>
          {check && !check.approved && <InfoBox tone="error">{check.reason}</InfoBox>}
          {state.phase === "error" && <InfoBox tone="error">{state.message}</InfoBox>}
          {confirm.isError && <InfoBox tone="error">{confirm.error.message}</InfoBox>}
          {state.phase === "error" ? (
            <Button label="Tentar de novo" onPress={() => setAttempt((n) => n + 1)} />
          ) : (
            <Button
              testID="tryon-use-photo"
              label={state.phase === "checking" ? "Conferindo a foto" : "Usar esta foto"}
              onPress={use}
              loading={state.phase === "checking" || confirm.isPending}
              disabled={!check?.approved}
            />
          )}
          <Button variant="text" label="Tirar outra" onPress={() => router.back()} disabled={confirm.isPending} />
        </>
      }
    >
      <Photo isPrivate fit="contain" uri={photo.uri} label="Sua foto de corpo inteiro" style={styles.photo} />
      <Card>
        {CHECKS.map((item, index) => {
          const ok = check?.[item.key];
          return (
            <Row
              key={item.key}
              testID={`tryon-check-${item.key}`}
              last={index === CHECKS.length - 1}
              label={item.label}
              value={check ? (ok ? "Ok" : "Ajustar") : "…"}
              danger={check ? !ok : false}
            />
          );
        })}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { height: 360, borderRadius: radius.cardLg, backgroundColor: color.surface.placeholder },
});
