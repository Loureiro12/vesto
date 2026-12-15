import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  // gcTime longo para o cache persistido servir à consulta sem conexão.
  defaultOptions: { queries: { retry: 1, staleTime: 5_000, gcTime: 7 * 24 * 60 * 60 * 1000 } },
});

/** Roupas, looks e perfil já sincronizados continuam visíveis sem rede. */
export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: "vesto.query.v1" });

/** URLs assinadas expiram, então não vale a pena guardá-las em disco. */
// Clima, permissão de localização e autorização de IA mudam fora do app e não devem vir do disco.
export const shouldPersist = (queryKey: readonly unknown[]) =>
  !["signed", "weather", "location-permission", "ai-consent"].includes(String(queryKey[0]));
