import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSession } from "./session";

// Primeiros passos: um roteiro guiado pelas abas do app para quem acabou de
// chegar. Cada passo mora numa aba e aparece como um cartão no topo dela, com
// a explicação e a tarefa daquele ponto (cadastrar a primeira peça, criar um
// look...). O usuário anda pelo app de verdade, não por telas de demonstração.
//
// O andamento fica no aparelho, por conta. Quem reinstala o app vê o roteiro
// de novo e pode pular com um toque.

export type TourTab = "home" | "wardrobe" | "looks" | "evolution" | "profile";
export type TourStepId = "welcome" | "wardrobe" | "looks" | "tryon" | "evolution" | "profile";

export const TOUR_STEPS: { id: TourStepId; tab: TourTab; route: "/" | "/wardrobe" | "/looks" | "/evolution" | "/profile" }[] = [
  { id: "welcome", tab: "home", route: "/" },
  { id: "wardrobe", tab: "wardrobe", route: "/wardrobe" },
  { id: "looks", tab: "looks", route: "/looks" },
  { id: "tryon", tab: "looks", route: "/looks" },
  { id: "evolution", tab: "evolution", route: "/evolution" },
  { id: "profile", tab: "profile", route: "/profile" },
];

type Stored = { step: number; done: boolean };

type TourState = {
  /** false enquanto o andamento ainda está sendo lido do aparelho. */
  loaded: boolean;
  active: boolean;
  index: number;
  total: number;
  step: (typeof TOUR_STEPS)[number];
  next: () => void;
  back: () => void;
  /** Encerra o roteiro (pular ou concluir). */
  finish: () => void;
  restart: () => void;
};

const storageKey = (userId: string) => `vestory.tour.v1:${userId}`;

const TourContext = createContext<TourState | null>(null);

export function TourProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  // O andamento lido vale só para a conta de onde veio: ao trocar de conta, o
  // que está em memória é ignorado até a leitura da nova terminar.
  const [loaded, setLoaded] = useState<{ userId: string; value: Stored } | null>(null);
  const stored = loaded && loaded.userId === userId ? loaded.value : null;

  useEffect(() => {
    let cancelled = false;
    if (!userId) return;
    const setStored = (value: Stored) => setLoaded({ userId, value });
    AsyncStorage.getItem(storageKey(userId))
      .then((raw) => {
        if (cancelled) return;
        const parsed = raw ? (JSON.parse(raw) as Partial<Stored>) : null;
        const step = Math.min(Math.max(Number(parsed?.step) || 0, 0), TOUR_STEPS.length - 1);
        setStored({ step, done: parsed?.done === true });
      })
      // Sem leitura do aparelho, o roteiro começa do início: é melhor repetir do que sumir.
      .catch(() => {
        if (!cancelled) setStored({ step: 0, done: false });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const save = useCallback(
    (value: Stored) => {
      if (!userId) return;
      setLoaded({ userId, value });
      void AsyncStorage.setItem(storageKey(userId), JSON.stringify(value)).catch(() => undefined);
    },
    [userId],
  );

  const value = useMemo<TourState>(() => {
    const index = stored?.step ?? 0;
    const goTo = (step: number) => {
      save({ step, done: false });
      router.navigate(TOUR_STEPS[step]!.route);
    };
    return {
      loaded: stored !== null,
      active: stored !== null && !stored.done,
      index,
      total: TOUR_STEPS.length,
      step: TOUR_STEPS[index]!,
      next: () => (index >= TOUR_STEPS.length - 1 ? save({ step: index, done: true }) : goTo(index + 1)),
      back: () => index > 0 && goTo(index - 1),
      finish: () => save({ step: index, done: true }),
      restart: () => goTo(0),
    };
  }, [stored, save]);

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

export function useTour(): TourState {
  const value = useContext(TourContext);
  if (!value) throw new Error("useTour precisa estar dentro de TourProvider.");
  return value;
}
