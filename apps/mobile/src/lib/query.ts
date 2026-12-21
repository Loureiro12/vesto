import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient, focusManager, onlineManager } from "@tanstack/react-query";
import * as Application from "expo-application";
import * as Network from "expo-network";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

// Dados primeiro do aparelho, rede só quando precisa.
//
// - Tudo o que já foi carregado fica guardado em disco e aparece na hora, com
//   ou sem conexão.
// - Um dado carregado há menos de FRESH_MS não é buscado de novo ao trocar de
//   tela. Quem muda o dado (salvar, apagar, gerar) já invalida a consulta
//   certa, então a tela não fica desatualizada por causa disso.
// - Sem conexão, as consultas esperam em vez de falhar, e voltam sozinhas
//   quando a rede retorna. Ao reabrir o app, só o que está velho é refeito.
// - As ações (salvar, gerar, comprar) continuam tentando na hora e falham com
//   o aviso de sempre quando não há rede.

const DAY = 24 * 60 * 60 * 1000;
/** Por quanto tempo o que está em disco ainda serve para abrir o app sem rede. */
const KEEP_MS = 30 * DAY;
/** Por quanto tempo um dado carregado é considerado atual. */
export const FRESH_MS = 5 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: FRESH_MS, gcTime: KEEP_MS, networkMode: "online" },
    mutations: { networkMode: "always" },
  },
});

// Só "desconectado" com certeza tira o app do ar: rede sem internet continua
// tentando, como antes, e mostra o erro da própria tela.
const connected = (state: Network.NetworkState) => state.isConnected !== false;

onlineManager.setEventListener((setOnline) => {
  void Network.getNetworkStateAsync().then((state) => setOnline(connected(state)), () => undefined);
  const subscription = Network.addNetworkStateListener((state) => setOnline(connected(state)));
  return () => subscription.remove();
});

// Voltar ao app refaz só as consultas vencidas.
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener("change", (state) => setFocused(state === "active"));
  return () => subscription.remove();
});

/** Falso quando o aparelho está sem conexão. */
export const useOnline = () =>
  useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  );

/** Roupas, looks e perfil já sincronizados continuam visíveis sem rede. */
export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: "vesto.query.v1" });

export const persistOptions = {
  persister,
  maxAge: KEEP_MS,
  // Uma versão nova do app pode mudar o formato dos dados: o que foi guardado pela anterior é descartado.
  buster: Application.nativeApplicationVersion ?? "dev",
};

// Os endereços das fotos têm o próprio armazenamento (signed.ts). Clima,
// permissão de localização e autorização de IA mudam fora do app e não devem vir do disco.
export const shouldPersist = (queryKey: readonly unknown[]) =>
  !["signed", "weather", "location-permission", "ai-consent"].includes(String(queryKey[0]));
