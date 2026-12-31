import { router, type Href } from "expo-router";

// Quem sai de uma tela para fotografar volta para ela depois de confirmar a
// peça, e não para o guarda-roupa: o look com peça faltando, a escolha das
// peças do primeiro look ou a peça que estava com a foto de exemplo.

export type CaptureParams = { look?: string; first?: string; replace?: string; from?: string };

let origin: CaptureParams = {};

function destination(): Href | null {
  if (origin.look) return `/look/${origin.look}`;
  if (origin.first) return "/first-look";
  if (origin.replace) return origin.from === "home" ? "/" : `/item/${origin.replace}`;
  return null;
}

/** A captura informa de onde veio; aberta por outro caminho, esquece a origem. */
export const setCaptureOrigin = (params: CaptureParams): void => {
  origin = params;
};

/** Cadastrar mais uma peça a partir das pendências, sem perder a volta. */
export function captureHref(): Href {
  const { look, first } = origin;
  return { pathname: "/capture", params: { ...(look && { look }), ...(first && { first }) } };
}

/** Outra foto para a mesma peça, a que tinha a foto de exemplo. */
export const replaceHref = (itemId: string): Href => ({ pathname: "/capture", params: { replace: itemId, ...(origin.from && { from: origin.from }) } });

/** Fim do cadastro: volta à tela que esperava a peça, ou ao guarda-roupa. */
export function leaveItems(): void {
  const href = destination();
  if (href) router.dismissTo(href);
  else router.replace("/wardrobe");
}

/** Sair das pendências sem terminar: só a escolha das peças do primeiro look espera a foto. */
export function leavePending(): void {
  if (origin.first) return leaveItems();
  setCaptureOrigin({});
  router.replace("/wardrobe");
}
