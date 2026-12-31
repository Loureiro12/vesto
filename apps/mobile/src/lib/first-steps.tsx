import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { LIMITS, isExample } from "@vesto/domain";
import { useHasPreview, useItems, useLooks } from "./api";
import { useSession } from "./session";

// Primeiros passos. Até o primeiro look, o Início convida a marcar as peças
// (/first-look). Depois dele, uma lista curta diz o que falta para o app ficar
// com a cara da pessoa, e cada aba se explica na primeira visita (Tip).
//
// O que vem dos dados da conta (looks, peças, prévias) não é guardado. No
// aparelho, por conta, fica só o que a pessoa já fechou.

export type TipId = "looks" | "evolution" | "profile" | "pending" | "review";
const TIPS: TipId[] = ["looks", "evolution", "profile", "pending", "review"];

type Stored = {
  /** A lista foi fechada. */
  hidden: boolean;
  /** Reaberta em Perfil: aparece mesmo com tudo feito. */
  reopened: boolean;
  seen: TipId[];
};
const FRESH: Stored = { hidden: false, reopened: false, seen: [] };

type StepsState = {
  /** null enquanto o aparelho não respondeu. */
  stored: Stored | null;
  hide: () => void;
  reopen: () => void;
  see: (tip: TipId) => void;
};

const storageKey = (userId: string) => `vestory.first-steps.v1:${userId}`;
/** Roteiro antigo, de seis passos: quem já o terminou ou pulou não recebe a lista nem as dicas. */
const oldTourKey = (userId: string) => `vestory.tour.v1:${userId}`;

async function read(userId: string): Promise<Stored> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (raw) return { ...FRESH, ...(JSON.parse(raw) as Partial<Stored>) };
    const old = await AsyncStorage.getItem(oldTourKey(userId));
    if (old && (JSON.parse(old) as { done?: boolean }).done) return { hidden: true, reopened: false, seen: TIPS };
  } catch {
    // Sem leitura do aparelho, começa do início: é melhor repetir do que sumir.
  }
  return FRESH;
}

const StepsContext = createContext<StepsState | null>(null);

export function FirstStepsProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  // O que foi lido vale só para a conta de onde veio.
  const [loaded, setLoaded] = useState<{ userId: string; value: Stored } | null>(null);
  const stored = loaded && loaded.userId === userId ? loaded.value : null;

  useEffect(() => {
    let cancelled = false;
    if (!userId) return;
    void read(userId).then((value) => !cancelled && setLoaded({ userId, value }));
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

  const value = useMemo<StepsState>(() => {
    const current = stored ?? FRESH;
    return {
      stored,
      hide: () => save({ ...current, hidden: true, reopened: false }),
      reopen: () => save({ ...FRESH, reopened: true }),
      see: (tip) => save({ ...current, seen: [...new Set([...current.seen, tip])] }),
    };
  }, [stored, save]);

  return <StepsContext.Provider value={value}>{children}</StepsContext.Provider>;
}

export function useStoredSteps(): StepsState {
  const value = useContext(StepsContext);
  if (!value) throw new Error("useStoredSteps precisa estar dentro de FirstStepsProvider.");
  return value;
}

/** A conta ainda não tem nenhum look. false também enquanto a lista não chegou. */
export function useNoLookYet(): boolean {
  const looks = useLooks();
  return looks.data !== undefined && looks.data.length === 0;
}

/** O que o Início mostra: o convite, a lista ou nada; undefined enquanto não dá para saber. */
export function useFirstSteps() {
  const { stored } = useStoredSteps();
  const looks = useLooks().data;
  const items = useItems().data;
  const preview = useHasPreview();

  // Peças marcadas na lista de básicas. As trocadas pela foto da pessoa seguem com catalog_id.
  const marked = (items ?? []).filter((i) => i.catalog_id !== null);
  const examples = marked.filter(isExample);
  const ready = (items ?? []).filter((i) => i.status === "READY").length;
  const progress = {
    marked: marked.length,
    replaced: marked.filter((i) => !isExample(i) && i.status === "READY").length,
    ready,
    enough: ready >= LIMITS.activationItems,
    preview: preview.data === true,
  };
  const complete = progress.replaced === progress.marked && progress.enough && progress.preview;

  let card: "invite" | "checklist" | "none" | undefined;
  if (looks === undefined || items === undefined || stored === null) card = undefined;
  else if (looks.length === 0) card = "invite";
  // Sem saber da prévia (rede), não dá para dizer que falta: espera.
  else if (stored.hidden || (complete && !stored.reopened)) card = "none";
  else card = preview.data === undefined && !preview.isError ? undefined : "checklist";

  return { card, progress, complete, examples };
}
