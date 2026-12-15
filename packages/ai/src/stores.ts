import { WISH_LIMITS, storeNameFromUrl, type StoreOffer } from "@vesto/domain";
import type { StoreSearchOutput } from "./provider.ts";
import { AiStoreSearchSchema } from "./schemas.ts";

export type SearchHit = { url: string; title: string };

/** Mesmo endereço, sem diferença de barra final, fragmento ou maiúsculas no domínio. */
function urlKey(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    return `${url.hostname.toLowerCase().replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}`;
  } catch {
    return null;
  }
}

function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

const clean = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Monta as ofertas a partir da resposta do modelo e dos resultados reais da
 * busca. Um endereço só entra se a busca o trouxe: o que o modelo escreveu de
 * memória (e pode não existir) fica de fora. O endereço gravado é o do
 * resultado, não o texto do modelo.
 */
export function pickStoreOffers(text: string, hits: SearchHit[]): StoreSearchOutput {
  const real = new Map<string, SearchHit>();
  for (const hit of hits) {
    const key = urlKey(hit.url);
    if (key && !real.has(key)) real.set(key, hit);
  }
  const parsed = AiStoreSearchSchema.safeParse(parseJson(text));
  const offers: StoreOffer[] = [];
  const seen = new Set<string>();
  if (parsed.success) {
    for (const offer of parsed.data.offers) {
      const key = urlKey(offer.url);
      const hit = key ? real.get(key) : undefined;
      if (!key || !hit || seen.has(key)) continue;
      seen.add(key);
      offers.push({
        store: clean(offer.store, 40) || storeNameFromUrl(hit.url),
        title: clean(offer.title, 120) || clean(hit.title, 120),
        url: hit.url,
        price: offer.price ? clean(offer.price, 24) : null,
      });
      if (offers.length >= WISH_LIMITS.maxOffers) break;
    }
  }
  const note = parsed.success && parsed.data.note ? clean(parsed.data.note, 200) : null;
  return { offers, note };
}
