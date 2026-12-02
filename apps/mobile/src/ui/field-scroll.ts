import { createContext, useCallback, useContext, useRef, type ComponentRef } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, TextInput } from "react-native";

// Com o teclado aberto sobra pouca altura, e o campo em foco pode ficar fora
// da área visível. As telas com rolagem publicam aqui uma função que traz o
// campo para perto do topo, deixando o rótulo à mostra.

export type InputInstance = ComponentRef<typeof TextInput>;
type ScrollInstance = ComponentRef<typeof ScrollView>;
type Reveal = (input: InputInstance) => void;

export const FieldScrollContext = createContext<Reveal | null>(null);

/** Espaço acima do campo depois da rolagem, para o rótulo continuar visível. */
const TOP_GAP = 44;

/**
 * A área de rolagem encolhe com uma animação de cerca de 250 ms. Antes de ela
 * terminar, o sistema ainda considera a altura antiga e ignora o pedido de
 * rolagem, então o ajuste espera a animação assentar.
 */
const SETTLE_MS = 360;

export function useFieldScroll() {
  const scroll = useRef<ScrollInstance>(null);
  const offset = useRef(0);
  const focused = useRef<InputInstance | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  // A rolagem só tem efeito quando a área já encolheu por causa do teclado, e
  // ao trocar de campo o teclado some e volta por um instante. Por isso o
  // ajuste é refeito a cada mudança de altura da área, e não numa hora marcada.
  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const view = scroll.current;
      const input = focused.current;
      if (!view || !input?.isFocused()) return;
      view.measureInWindow((_sx: number, scrollTop: number) => {
        input.measureInWindow((_x: number, fieldTop: number) => {
          view.scrollTo({ y: Math.max(0, offset.current + fieldTop - scrollTop - TOP_GAP), animated: true });
        });
      });
    }, SETTLE_MS);
  }, []);

  const reveal = useCallback<Reveal>(
    (input) => {
      focused.current = input;
      schedule();
    },
    [schedule],
  );

  return { scroll, reveal, onScroll, onLayout: schedule };
}

export const useRevealField = () => useContext(FieldScrollContext);
