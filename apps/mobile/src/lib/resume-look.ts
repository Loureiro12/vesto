import { router } from "expo-router";

// Quem sai de um look com peça faltando para fotografar uma parecida volta
// para o mesmo look depois de confirmar a peça, e não para o guarda-roupa.

let generationId: string | null = null;

/** A captura informa de onde veio; aberta por outro caminho, esquece o look. */
export const setResumeLook = (id: string | null): void => {
  generationId = id;
};

export const captureHref = () => (generationId ? { pathname: "/capture" as const, params: { look: generationId } } : ("/capture" as const));

/** Fim do cadastro: volta ao look que esperava a peça, ou ao guarda-roupa. */
export function leaveItems(): void {
  if (generationId) router.dismissTo(`/look/${generationId}`);
  else router.replace("/wardrobe");
}
