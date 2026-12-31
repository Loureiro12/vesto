import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image, type ImageSource } from "expo-image";
import { useSyncExternalStore } from "react";
import { catalogIdOf } from "@vesto/domain";
import { CATALOG_IMAGES } from "./catalog-images";

// Fotos do bucket privado sem baixar de novo.
//
// O endereço assinado de uma foto muda a cada pedido e vence em uma hora. Como
// o cache de imagens guardava por endereço, a mesma foto era baixada de novo a
// cada abertura do app. Aqui cada foto ganha uma chave fixa (caminho do arquivo
// mais a versão dele) e o cache em disco passa a responder por essa chave:
//  - o último endereço de cada foto fica guardado no aparelho;
//  - com a foto já em disco, nenhum endereço novo é pedido e nada é baixado,
//    com ou sem rede;
//  - só a foto que ainda não está no aparelho pede endereço e download.

const STORAGE_KEY = "vesto.signed.v1";
/** Os endereços duram uma hora no servidor; aqui valem 50 minutos. */
export const SIGNED_TTL_MS = 50 * 60 * 1000;
/** Teto do que vai para o disco (uma linha do AsyncStorage no Android comporta até 2 MB). */
const MAX_ENTRIES = 2000;

type Entry = { url: string; expires: number };

const entries = new Map<string, Entry>();
/** Chave de cache de cada endereço já visto, para montar a fonte da imagem. */
const cacheKeys = new Map<string, string>();
/** Fotos que o cache em disco confirmou ter, nesta abertura do app. */
const onDisk = new Set<string>();

let hydrated = false;
let epoch = 0;
const listeners = new Set<() => void>();
const emit = () => {
  epoch += 1;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Identifica uma foto: `version` muda quando o arquivo é trocado no mesmo caminho. */
export const entryKey = (path: string, version: string) => `${version}|${path}`;
const cacheKeyOf = (key: string) => `vestory:${key}`;

void AsyncStorage.getItem(STORAGE_KEY)
  .then((raw) => {
    const saved = raw ? (JSON.parse(raw) as [string, Entry][]) : [];
    for (const [key, entry] of saved) {
      // O que chegou durante a leitura é mais novo do que o que estava em disco.
      if (entries.has(key) || typeof entry?.url !== "string") continue;
      entries.set(key, entry);
      cacheKeys.set(entry.url, cacheKeyOf(key));
    }
  })
  .catch(() => undefined)
  .finally(() => {
    hydrated = true;
    emit();
  });

let saving: ReturnType<typeof setTimeout> | undefined;
function scheduleSave() {
  if (saving) clearTimeout(saving);
  saving = setTimeout(() => {
    const newest = [...entries].sort((a, b) => b[1].expires - a[1].expires).slice(0, MAX_ENTRIES);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(newest)).catch(() => undefined);
  }, 800);
}

/**
 * Muda quando os endereços guardados terminam de ser lidos do aparelho ou
 * quando uma foto dada como "em disco" falha. Zero enquanto a leitura não acaba.
 */
export const useSignedEpoch = () => useSyncExternalStore(subscribe, () => (hydrated ? epoch : 0));

/** Endereço conhecido da foto. `settled`: não precisa pedir outro agora. */
export function lookupSigned(key: string): { url: string; settled: boolean } | undefined {
  const entry = entries.get(key);
  return entry && { url: entry.url, settled: entry.expires > Date.now() || onDisk.has(key) };
}

export function rememberSigned(key: string, url: string) {
  entries.set(key, { url, expires: Date.now() + SIGNED_TTL_MS });
  cacheKeys.set(url, cacheKeyOf(key));
  scheduleSave();
}

/** A foto já está no cache em disco? Se estiver, o endereço vencido continua servindo. */
export async function signedOnDisk(key: string): Promise<boolean> {
  if (onDisk.has(key)) return true;
  const path = await Image.getCachePathAsync(cacheKeyOf(key)).catch(() => null);
  if (path) onDisk.add(key);
  return Boolean(path);
}

/** Foto de exemplo (peça marcada na lista de básicas): vai dentro do app, não no Storage. */
export const isCatalogPhoto = (path: string): boolean => catalogIdOf(path) !== null;

/** Fonte para o componente de imagem: o endereço mais a chave fixa de cache. */
export function imageSource(uri: string): ImageSource | number {
  const example = CATALOG_IMAGES[catalogIdOf(uri) ?? ""];
  if (example) return example;
  const cacheKey = cacheKeys.get(uri);
  return cacheKey ? { uri, cacheKey } : { uri };
}

/** A imagem não carregou: se contávamos com o disco, deixa de contar e um endereço novo é pedido. */
export function imageFailed(uri: string) {
  const cacheKey = cacheKeys.get(uri);
  const key = cacheKey?.slice("vestory:".length);
  if (key && onDisk.delete(key)) emit();
}

/** Apaga endereços e fotos guardados no aparelho: ao sair da conta ou apagar fotos pessoais. */
export async function clearImageCache() {
  if (saving) clearTimeout(saving);
  entries.clear();
  cacheKeys.clear();
  onDisk.clear();
  emit();
  await Promise.all([
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined),
    Image.clearDiskCache().catch(() => false),
    Image.clearMemoryCache().catch(() => false),
  ]);
}
