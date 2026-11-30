import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error("Defina EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY em apps/mobile/.env.");
}

export const supabase = createClient(url, anonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/**
 * A POC não tem telas de login: cada instalação entra como usuário anônimo do
 * Supabase, o que já dá um user_id real para o RLS e para o Storage.
 */
export async function ensureSession(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    // A sessão guardada pode ser de um usuário que não existe mais (por exemplo
    // depois de `supabase db reset`). Nesse caso, começa uma nova.
    const { data: current, error } = await supabase.auth.getUser();
    if (!error && current.user) return current.user.id;
    if (error && error.status === undefined) throw new Error(error.message);
    await supabase.auth.signOut({ scope: "local" });
  }
  const { data: created, error } = await supabase.auth.signInAnonymously();
  if (error || !created.user) throw new Error(error?.message ?? "Não foi possível iniciar a sessão.");
  return created.user.id;
}
