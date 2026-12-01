import { Redirect } from "expo-router";

// Destino de vestory://auth-callback no login com Google. No iOS o retorno é
// capturado pela sessão do navegador e esta rota nem abre; no Android o link
// pode chegar aqui, e a tela inicial decide o próximo passo.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
