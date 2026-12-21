import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";
import { Platform } from "react-native";
import { queryClient } from "./query";
import { supabase } from "./supabase";

// Código de indicação de influenciador. O vínculo com a conta é feito no
// servidor (função redeem_referral_code), uma vez só. Antes de a conta
// existir, o código fica guardado no aparelho:
// - no Android, o Google Play entrega o código do link depois da instalação;
// - no iPhone (e em qualquer caso), a pessoa pode digitar o código.

export type ReferralSource = "LINK" | "CODE";
type Pending = { code: string; source: ReferralSource };

const PENDING_KEY = "vesto.referral.pending";
const INSTALL_KEY = "vesto.referral.install-checked";
export const referralKey = ["referral"] as const;
export const REFERRAL_MAX_LENGTH = 20;

/** Como o servidor guarda: maiúsculas, só letras e números. */
export const normalizeReferralCode = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, REFERRAL_MAX_LENGTH);

export async function getPendingReferral(): Promise<Pending | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<Pending>) : null;
    return value?.code ? { code: value.code, source: value.source === "LINK" ? "LINK" : "CODE" } : null;
  } catch {
    return null;
  }
}

/** Guarda o código até a conta existir. Texto vazio apaga. */
export async function setPendingReferral(text: string, source: ReferralSource): Promise<void> {
  const code = normalizeReferralCode(text);
  try {
    if (code) await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ code, source }));
    else await AsyncStorage.removeItem(PENDING_KEY);
  } catch {
    // Sem armazenamento, o código só não é lembrado.
  }
}

/**
 * Android: lê uma vez o texto que o Google Play guarda do link de instalação
 * (…&referrer=vestory_code%3DCODIGO) e deixa o código pendente.
 */
async function captureInstallReferrer(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    if (await AsyncStorage.getItem(INSTALL_KEY)) return;
    const { getInstallReferrerAsync } = await import("expo-application");
    const referrer = await getInstallReferrerAsync();
    await AsyncStorage.setItem(INSTALL_KEY, "1");
    const code = normalizeReferralCode(new URLSearchParams(referrer).get("vestory_code") ?? "");
    if (code.length >= 4 && !(await getPendingReferral())) await setPendingReferral(code, "LINK");
  } catch {
    // Sem o Google Play (ou em build antigo), segue sem código.
  }
}

/** Resolve quando a leitura do link de instalação terminou (na hora, fora do Android). */
export const installReferrerReady: Promise<void> = captureInstallReferrer();

export async function referralCodeValid(text: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("referral_code_valid", { p_code: normalizeReferralCode(text) });
  if (error) throw new Error("Não foi possível conferir o código. Verifique a conexão e tente de novo.");
  return data === true;
}

const REDEEM_ERRORS: Record<string, string> = {
  REFERRAL_INVALID_CODE: "Código não encontrado. Confira as letras e os números.",
  REFERRAL_ALREADY_SET: "Sua conta já tem um código de indicação.",
  REFERRAL_TOO_LATE: "O código só pode ser informado antes da primeira compra.",
};

/** Vincula a conta logada ao código. Lança erro com a mensagem para a tela. */
export async function redeemReferral(text: string, source: ReferralSource = "CODE"): Promise<string> {
  const { data, error } = await supabase.rpc("redeem_referral_code", { p_code: normalizeReferralCode(text), p_source: source });
  if (error) {
    const known = Object.keys(REDEEM_ERRORS).find((code) => error.message.includes(code));
    const failure = new Error(known ? REDEEM_ERRORS[known] : "Não foi possível salvar o código. Tente de novo.");
    (failure as Error & { final?: boolean }).final = Boolean(known);
    throw failure;
  }
  await queryClient.invalidateQueries({ queryKey: referralKey });
  return data as string;
}

/**
 * Depois do login: se há um código guardado no aparelho, vincula. Recusa
 * definitiva (código inválido, conta já vinculada) apaga o pendente; falha de
 * conexão mantém, para tentar de novo na próxima abertura.
 */
export async function redeemPendingReferral(): Promise<void> {
  await installReferrerReady;
  const pending = await getPendingReferral();
  if (!pending) return;
  try {
    await redeemReferral(pending.code, pending.source);
    await setPendingReferral("", "CODE");
  } catch (error) {
    if ((error as { final?: boolean }).final) await setPendingReferral("", "CODE");
  }
}

/** Código já vinculado à conta, ou nulo. */
export function useMyReferral() {
  return useQuery({
    queryKey: referralKey,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.rpc("my_referral_code");
      if (error) throw new Error(error.message);
      return (data as string | null) ?? null;
    },
  });
}
