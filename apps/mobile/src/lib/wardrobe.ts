import { useMemo } from "react";
import { computeStyleGap, rowToWardrobeItem, type WardrobeItem } from "@vesto/domain";
import { useItems } from "./api";
import { useSession } from "./session";

/** Peças confirmadas, já no formato do domínio. */
export function useReadyItems(): WardrobeItem[] {
  const items = useItems();
  return useMemo(
    () =>
      (items.data ?? [])
        .filter((row) => row.status === "READY")
        .map(rowToWardrobeItem)
        .filter((item): item is WardrobeItem => item !== null),
    [items.data],
  );
}

/**
 * Style Gap calculado no aparelho com o mesmo código do domínio. O handoff
 * prevê o recálculo no backend; aqui ele acompanha as peças em tempo real.
 */
export function useStyleGap() {
  const { profile } = useSession();
  const items = useReadyItems();
  return useMemo(() => computeStyleGap(items, profile?.style_desired ?? null), [items, profile?.style_desired]);
}
