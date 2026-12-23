import { PostHogMaskView } from "posthog-react-native";
import type { ViewProps } from "react-native";

/**
 * Cobre o que está dentro na gravação de sessão do PostHog (vira um bloco
 * preto), sem mudar nada na tela. A gravação mostra os textos e as imagens do
 * app; o que é da pessoa fica aqui dentro: o que ela digita, nome e e-mail, a
 * foto do provador, as prévias nela e as referências que ela envia.
 *
 * A marca é um accessibilityLabel na View. Dentro de um elemento `accessible`
 * sem rótulo próprio o leitor de tela leria essa marca: dê um
 * accessibilityLabel a esse elemento.
 */
export function Private(props: ViewProps) {
  return <PostHogMaskView {...props}>{props.children}</PostHogMaskView>;
}
