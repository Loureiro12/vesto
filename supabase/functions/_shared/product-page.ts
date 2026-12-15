import type { ImageMediaType } from "@vesto/ai";
import { normalizeProductUrl } from "@vesto/domain";

// Leitura da página de uma loja a partir do link que o usuário informou. O
// endereço vem de fora, então cada requisição (inclusive cada redirecionamento)
// passa pela mesma validação: só http(s), só nome de site público, nunca um
// endereço de rede interna. O conteúdo lido é tratado como dado: só título,
// descrição, preço e imagem saem daqui.

const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 800_000;
const MAX_IMAGE_BYTES = 4_000_000;
const USER_AGENT = "Mozilla/5.0 (compatible; VestoryBot/1.0)";
const IMAGE_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];

export type ProductPage = {
  title: string | null;
  description: string | null;
  site: string | null;
  price: string | null;
  imageUrl: string | null;
};

function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v6 = ip.toLowerCase();
    return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80") || v6.startsWith("::ffff:");
  }
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** Recusa nomes que resolvem para rede interna. Sem resolução de DNS disponível, vale só a checagem do nome. */
async function resolvesToPublic(hostname: string): Promise<boolean> {
  try {
    const [v4, v6] = await Promise.all([
      Deno.resolveDns(hostname, "A").catch(() => [] as string[]),
      Deno.resolveDns(hostname, "AAAA").catch(() => [] as string[]),
    ]);
    const all = [...v4, ...v6];
    return all.length === 0 ? true : !all.some(isPrivateAddress);
  } catch {
    return true;
  }
}

async function safeFetch(rawUrl: string, accept: string): Promise<Response | null> {
  let current = normalizeProductUrl(rawUrl);
  for (let hop = 0; current && hop <= MAX_REDIRECTS; hop += 1) {
    if (!(await resolvesToPublic(new URL(current).hostname))) return null;
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "pt-BR,pt;q=0.9" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      current = location ? normalizeProductUrl(new URL(location, current).toString()) : null;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    return response;
  }
  return null;
}

/** Lê o corpo até o limite; devolve null se passar dele (quando `strict`) ou corta ali. */
async function readLimited(response: Response, limit: number, strict: boolean): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      if (strict) return null;
      chunks.push(value.slice(0, value.length - (total - limit)));
      total = limit;
      break;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match)
    .replace(/\s+/g, " ")
    .trim();
}

function metaTags(html: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attribute = (name: string) => new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
    const key = attribute("property") ?? attribute("name") ?? attribute("itemprop");
    const content = attribute("content");
    const name = (key?.[2] ?? key?.[3])?.toLowerCase();
    const value = content?.[2] ?? content?.[3];
    if (name && value && !tags.has(name)) tags.set(name, decode(value));
  }
  return tags;
}

function formatPrice(amount: string | undefined, currency: string | undefined): string | null {
  if (!amount || (currency ?? "BRL").toUpperCase() !== "BRL") return null;
  const value = Number(amount.includes(",") ? amount.replace(/\./g, "").replace(",", ".") : amount);
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) return null;
  return `R$ ${value.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/** Extrai título, descrição, preço e imagem das marcações da página (Open Graph e JSON-LD). */
export function parseProductPage(html: string, pageUrl: string): ProductPage {
  const meta = metaTags(html);
  const titleTag = /<title[^>]*>([^<]{1,300})<\/title>/i.exec(html)?.[1];
  const title = meta.get("og:title") ?? meta.get("twitter:title") ?? (titleTag ? decode(titleTag) : null);
  const description = meta.get("og:description") ?? meta.get("description") ?? null;
  const jsonPrice = /"price"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/.exec(html)?.[1];
  const jsonCurrency = /"priceCurrency"\s*:\s*"([A-Za-z]{3})"/.exec(html)?.[1];
  const price =
    formatPrice(meta.get("product:price:amount") ?? meta.get("og:price:amount"), meta.get("product:price:currency") ?? meta.get("og:price:currency")) ??
    formatPrice(jsonPrice, jsonCurrency);
  const image = meta.get("og:image:secure_url") ?? meta.get("og:image") ?? meta.get("twitter:image") ?? null;
  let imageUrl: string | null = null;
  if (image) {
    try {
      imageUrl = normalizeProductUrl(new URL(image, pageUrl).toString());
    } catch {
      imageUrl = null;
    }
  }
  return {
    title: title ? title.slice(0, 200) : null,
    description: description ? description.slice(0, 600) : null,
    site: meta.get("og:site_name")?.slice(0, 60) ?? null,
    price,
    imageUrl,
  };
}

/** null quando a página não pôde ser lida (bloqueio, erro, tempo esgotado, endereço recusado). */
export async function readProductPage(url: string): Promise<ProductPage | null> {
  try {
    const response = await safeFetch(url, "text/html,application/xhtml+xml");
    if (!response) return null;
    if (!(response.headers.get("content-type") ?? "").includes("html")) {
      await response.body?.cancel();
      return null;
    }
    const bytes = await readLimited(response, MAX_HTML_BYTES, false);
    if (!bytes) return null;
    const page = parseProductPage(new TextDecoder().decode(bytes), response.url || url);
    return page.title || page.imageUrl ? page : null;
  } catch {
    return null;
  }
}

export async function downloadImage(url: string): Promise<{ bytes: Uint8Array; mediaType: ImageMediaType } | null> {
  try {
    const response = await safeFetch(url, "image/webp,image/jpeg,image/png");
    if (!response) return null;
    const mediaType = IMAGE_TYPES.find((type) => (response.headers.get("content-type") ?? "").startsWith(type));
    if (!mediaType) {
      await response.body?.cancel();
      return null;
    }
    const bytes = await readLimited(response, MAX_IMAGE_BYTES, true);
    return bytes && bytes.length > 0 ? { bytes, mediaType } : null;
  } catch {
    return null;
  }
}
