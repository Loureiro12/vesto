import type { WishVerdict } from "@vesto/domain";
import type { Wish } from "./api";

export const VERDICT_TONE: Record<WishVerdict, "dark" | "warning" | "neutral"> = { BUY: "dark", CONSIDER: "warning", SKIP: "neutral" };

/** Nome para mostrar: o da ficha, o da página da loja ou a descrição do usuário. */
export function wishTitle(wish: Wish): string {
  return wish.attributes?.name ?? wish.page?.title ?? wish.description ?? "Peça desejada";
}
