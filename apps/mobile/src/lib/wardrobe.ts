import { useMemo } from "react";
import { computeStyleGap, evolutionPlan, rowToWardrobeItem, type WardrobeItem } from "@vesto/domain";
import { useItems, useLooks, useWishes } from "./api";
import { useSession } from "./session";
import { wishTitle } from "./wishlist";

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

/**
 * Plano de evolução: o "Na prática" dos looks usados e as ações que levam à
 * faixa "Alinhado". Só entram desejos analisados, ainda não comprados e que a
 * análise não desaconselhou.
 */
export function useEvolutionPlan() {
  const { profile } = useSession();
  const items = useReadyItems();
  const looks = useLooks();
  const wishes = useWishes();
  return useMemo(() => {
    const worn = (looks.data ?? [])
      .filter((look) => look.worn_at && !look.dismissed_at)
      .map((look) => ({ wornAt: look.worn_at!, itemIds: look.look_items.map((entry) => entry.item_id) }));
    const candidates = (wishes.data ?? []).flatMap((wish) =>
      wish.status === "READY" && !wish.purchased_at && wish.verdict !== "SKIP" && wish.attributes
        ? [{ id: wish.id, name: wishTitle(wish), attributes: wish.attributes }]
        : [],
    );
    return evolutionPlan(items, profile?.style_desired ?? null, worn, candidates);
  }, [items, profile?.style_desired, looks.data, wishes.data]);
}
