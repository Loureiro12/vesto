import type { AuthError } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { updateOnboarding } from "./onboarding-store";
import { supabase } from "./supabase";

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const CODE_LENGTH = 6;

/** Mensagem para o usuário, sem revelar se um e-mail tem conta. */
export function authMessage(error: AuthError, fallback: string): string {
  if (error.status === undefined || error.status === 0) return "Sem conexão. Verifique a internet e tente de novo.";
  if (error.status === 429 || error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  }
  if (error.code === "otp_expired") {
    return "Código inválido ou vencido. Confira os números ou peça um código novo.";
  }
  if (error.code === "weak_password") return "Escolha uma senha mais forte.";
  if (error.code === "same_password") return "A senha nova precisa ser diferente da atual.";
  return fallback;
}

// Provedores sociais habilitados neste build: "apple", "google" ou os dois.
// Só devem ser ligados depois de configurados no painel do Supabase.
const enabled = (process.env.EXPO_PUBLIC_AUTH_PROVIDERS ?? "")
  .split(",")
  .map((provider: string) => provider.trim().toLowerCase())
  .filter(Boolean);

export const googleEnabled = enabled.includes("google");

/** A Apple só existe no iOS 13 ou mais novo. */
export async function appleAvailable(): Promise<boolean> {
  return enabled.includes("apple") && (await AppleAuthentication.isAvailableAsync());
}

export type SocialResult = { status: "signedIn" } | { status: "cancelled" } | { status: "error"; message: string };

const failed = (message: string): SocialResult => ({ status: "error", message });

/**
 * Entrar com a Apple, nativo: o iOS devolve um token de identidade, que o
 * Supabase valida. O nonce liga o token a este pedido.
 */
export async function signInWithApple(): Promise<SocialResult> {
  try {
    const rawNonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) return failed("A Apple não devolveu a identificação. Tente de novo.");
    // A Apple só informa o nome na primeira autorização, e só aqui no aparelho.
    const givenName = credential.fullName?.givenName;
    if (givenName) updateOnboarding({ name: [givenName, credential.fullName?.familyName].filter(Boolean).join(" ") });
    const { error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
      nonce: rawNonce,
    });
    if (error) return failed(authMessage(error, "Não foi possível entrar com a Apple."));
    return { status: "signedIn" };
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return { status: "cancelled" };
    return failed("Não foi possível entrar com a Apple.");
  }
}

/**
 * Código novo da Apple, usado só ao excluir a conta. Nulo se a conta não usa a
 * Apple ou se a pessoa cancelar: a exclusão segue do mesmo jeito.
 */
export async function appleAuthorizationCode(): Promise<string | null> {
  try {
    if (!(await appleAvailable())) return null;
    const { data } = await supabase.auth.getUser();
    if (!data.user?.identities?.some((identity) => identity.provider === "apple")) return null;
    return (await AppleAuthentication.signInAsync()).authorizationCode;
  } catch {
    return null;
  }
}

/**
 * Entrar com o Google pelo navegador do sistema. O Supabase conduz o OAuth e
 * devolve o app em vestory://auth-callback com um código (PKCE).
 */
export async function signInWithGoogle(): Promise<SocialResult> {
  try {
    const redirectTo = Linking.createURL("auth-callback");
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url) return failed(error ? authMessage(error, "Não foi possível entrar com o Google.") : "Não foi possível entrar com o Google.");

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== "success") return { status: "cancelled" };

    const { queryParams } = Linking.parse(result.url);
    const code = typeof queryParams?.code === "string" ? queryParams.code : null;
    if (!code) return failed("O Google não concluiu o login. Tente de novo.");
    const exchange = await supabase.auth.exchangeCodeForSession(code);
    if (exchange.error) return failed(authMessage(exchange.error, "Não foi possível entrar com o Google."));
    return { status: "signedIn" };
  } catch {
    return failed("Não foi possível entrar com o Google.");
  }
}
