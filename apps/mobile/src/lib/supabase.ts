import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import * as ExpoCrypto from "expo-crypto";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error("Defina EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY em apps/mobile/.env.");
}

// O React Native não tem WebCrypto. Sem ele, o PKCE do login com Google cairia
// do desafio SHA-256 para o modo "plain", mais fraco. O expo-crypto cobre o
// que o cliente do Supabase usa: SHA-256 e números aleatórios.
const globalCrypto = (globalThis as { crypto?: Partial<Crypto> }).crypto;
if (!globalCrypto?.subtle) {
  (globalThis as { crypto?: unknown }).crypto = {
    ...globalCrypto,
    getRandomValues: globalCrypto?.getRandomValues ?? ExpoCrypto.getRandomValues,
    subtle: {
      digest: (algorithm: string, data: BufferSource) => ExpoCrypto.digest(algorithm as ExpoCrypto.CryptoDigestAlgorithm, data),
    },
  };
}

export const supabase = createClient(url, anonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // PKCE: o login com Google volta para o app com um código, que é trocado
    // pela sessão aqui mesmo, sem expor tokens na URL.
    flowType: "pkce",
  },
});

/** ID do usuário logado. As telas que chamam isto só existem com sessão. */
export async function ensureSession(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sua sessão expirou. Entre de novo.");
  return data.session.user.id;
}
