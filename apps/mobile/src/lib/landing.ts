import { router, useSegments } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import { useLooks } from "./api";
import { useLoginRunning } from "./first-offer";

// Depois de criar a conta, o primeiro destino é a escolha das peças do primeiro
// look (/first-look), e não o Início vazio. A troca do grupo de rotas é
// assíncrona, então a área logada consome este aviso quando chega às abas.
let pending = false;
const listeners = new Set<() => void>();

function setPending(value: boolean): void {
  pending = value;
  listeners.forEach((listener) => listener());
}

export const landOnFirstLook = (): void => setPending(true);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Mora no layout da área logada. */
export function FirstLookGate() {
  const waiting = useSyncExternalStore(subscribe, () => pending);
  const loginRunning = useLoginRunning();
  const looks = useLooks();
  const onTabs = (useSegments() as string[]).includes("(tabs)");
  // Quem respondeu o onboarding e entrou numa conta antiga já tem looks.
  const count = looks.isFetching ? undefined : (looks.data?.length ?? 0);

  useEffect(() => {
    if (!waiting || loginRunning || !onTabs || count === undefined) return;
    setPending(false);
    if (count === 0) router.push("/first-look");
  }, [waiting, loginRunning, onTabs, count]);

  return null;
}
