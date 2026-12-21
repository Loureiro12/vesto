import type { Slot } from "@vesto/domain";
import { AiError, type ImageMediaType } from "./provider.ts";

// Imagens geradas: a prévia do provador e a preparação da foto de cada peça.
// O Claude não gera imagens, então esta parte usa outro fornecedor, atrás de
// uma interface para poder trocar.

export type ImageInput = { base64: string; mediaType: ImageMediaType };

export type TryOnInput = {
  person: ImageInput;
  garments: (ImageInput & { slot: Slot; name: string })[];
};

export type TryOnOutput = { imageBase64: string; mediaType: ImageMediaType; model: string | null };

export interface ImageProvider {
  readonly name: "gemini" | "fake";
  generateTryOn(input: TryOnInput): Promise<TryOnOutput>;
  /**
   * Prepara a foto de uma peça para o guarda-roupa: só a roupa, centralizada,
   * em fundo branco e com a luz corrigida.
   */
  prepareGarment(photo: ImageInput): Promise<TryOnOutput>;
}

export const PREPARE_GARMENT_PROMPT = `This photo was taken by someone cataloguing their own wardrobe in an app. It shows one clothing item, a pair of shoes or an accessory, usually on a bed, a hanger, the floor or being held or worn. The app shows each item as a small product image, and later builds outfits from them, so the owner must recognise the item as exactly theirs.

Turn the photo into a clean catalogue image of that same item:
- Keep the item itself faithful: the same colour and shade, pattern, fabric texture, logo or print, buttons, collar, pockets, stitching, length and proportions. Do not restyle, recolour or idealise it, and do not add details that are not visible in the photo.
- Remove everything that is not the item: background, hanger, hands, body, furniture, floor, other objects and harsh shadows.
- Show the whole item from the front, laid flat or as on an invisible mannequin, with the natural shape it has when worn. Smooth out only the creases that come from how it was lying; keep the fabric looking real.
- Correct the lighting so the colour reads true: even, soft, neutral light, as in a product photo.
- Centre the item on a plain pure white background (#FFFFFF), filling most of the frame with a small margin all around.

If the photo shows a pair of shoes, keep the pair. Return a single photorealistic image and no text.`;

const SLOT_LABELS: Record<Slot, string> = {
  TOP: "top",
  BOTTOM: "trousers or shorts",
  FOOTWEAR: "shoes",
  OUTERWEAR: "jacket or outer layer, worn open over the top",
  ACCESSORY: "accessory",
};

export function buildTryOnPrompt(garments: TryOnInput["garments"]): string {
  const list = garments
    .map((g, index) => `- Image ${index + 2}: the ${SLOT_LABELS[g.slot]} ("${g.name}")`)
    .join("\n");
  return `This is a virtual fitting room for a wardrobe app. The user wants to see how an outfit made of clothes they own looks on them before getting dressed.

Image 1 is the user's own full-body photo. The other images are product-style photos of the garments, one garment per image:
${list}

Edit image 1 so the person is wearing exactly these garments and nothing else from the original outfit. The result is only useful if the user recognises themselves and their own clothes, so:
- Keep the person's face, hair, skin tone, body shape, proportions and pose exactly as in image 1. Do not slim, enlarge, retouch or beautify them. If they are holding something, such as a phone, keep it in their hand.
- Take the person out of the place where the photo was taken and put them in a plain photo studio: a seamless, light warm-grey backdrop that curves into the floor, with nothing else in the scene. Remove the room, mirror frame, furniture, objects, other people and any text or watermark from image 1.
- Light the scene like a simple studio portrait: soft, even, neutral light from the front, with a faint natural shadow on the floor under the feet. Relight the person to match, without changing their skin tone or the colours of the garments.
- Frame it as a vertical full-body portrait: the person standing upright, centred, whole body visible from head to shoes, with a small margin above the head and below the feet. If image 1 is tilted or cropped at the edges, straighten it and complete only the missing background, never the person.
- Reproduce each garment faithfully: same colour, pattern, fabric texture, collar, buttons and length as in its photo. Do not restyle it or add logos, text or accessories that are not in the list.
- Fit the garments naturally to the person's body and pose, with realistic folds and shadows. Show the whole body, from head to shoes.

Return a single photorealistic image and no text.`;
}

export type GeminiImageOptions = { apiKey: string; model?: string; baseUrl?: string };

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

export const DEFAULT_IMAGE_MODEL = "gemini-nano-banana-2.1";

type InteractionContent = { type?: string; data?: string; mime_type?: string; text?: string };
type InteractionResponse = {
  steps?: { type?: string; content?: InteractionContent[] }[];
  error?: { message?: string };
};

/**
 * Gemini (família Nano Banana) pela Interactions API, que aceita a foto da
 * pessoa e as fotos das peças na mesma chamada.
 *
 * Formato conforme a documentação de novembro de 2026; ainda não foi
 * exercitado contra a API real nesta POC.
 */
export class GeminiImageProvider implements ImageProvider {
  readonly name = "gemini";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(options: GeminiImageOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? DEFAULT_IMAGE_MODEL;
    this.baseUrl = (options.baseUrl ?? GEMINI_BASE_URL).replace(/\/+$/, "");
  }

  generateTryOn(input: TryOnInput): Promise<TryOnOutput> {
    // Sempre retrato 3:4 em estúdio, qualquer que seja o formato e o cenário da foto enviada.
    return this.generate(buildTryOnPrompt(input.garments), [input.person, ...input.garments], "3:4");
  }

  prepareGarment(photo: ImageInput): Promise<TryOnOutput> {
    // 3:4 é a proporção dos blocos de peça nas telas do app.
    return this.generate(PREPARE_GARMENT_PROMPT, [photo], "3:4");
  }

  private async generate(prompt: string, images: ImageInput[], aspectRatio?: string): Promise<TryOnOutput> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/v1beta/interactions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model: this.model,
          input: [
            { type: "text", text: prompt },
            ...images.map((image) => ({ type: "image", mime_type: image.mediaType, data: image.base64 })),
          ],
          response_format: {
            type: "image",
            mime_type: "image/jpeg",
            image_size: "1K",
            ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
          },
        }),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      throw new AiError("IMAGE_UPSTREAM", "Não foi possível falar com o gerador de imagens.", { cause: error });
    }

    const body = (await response.json().catch(() => null)) as InteractionResponse | null;
    if (!response.ok) {
      const detail = body?.error?.message ?? `HTTP ${response.status}`;
      if (response.status === 401 || response.status === 403) {
        throw new AiError("IMAGE_AUTH", `A chave do gerador de imagens foi recusada: ${detail}`);
      }
      if (response.status === 429) throw new AiError("IMAGE_RATE_LIMITED", `Limite do gerador de imagens atingido: ${detail}`);
      throw new AiError("IMAGE_UPSTREAM", `Erro do gerador de imagens: ${detail}`);
    }

    const blocks = (body?.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []);
    const image = blocks.find((b) => b.type === "image" && b.data);
    if (!image?.data) {
      // Sem imagem na resposta: o modelo recusou ou respondeu só com texto.
      const text = blocks.find((b) => b.type === "text")?.text?.slice(0, 200);
      throw new AiError("IMAGE_REFUSED", `O gerador não devolveu uma imagem${text ? `: ${text}` : "."}`);
    }
    const mediaType = image.mime_type === "image/png" || image.mime_type === "image/webp" ? image.mime_type : "image/jpeg";
    return { imageBase64: image.data, mediaType, model: this.model };
  }
}

/**
 * Provedor determinístico para testes: devolve a própria foto da pessoa, sem
 * vestir nada. Serve para exercitar o fluxo, não para avaliar o provador.
 */
export class FakeImageProvider implements ImageProvider {
  readonly name = "fake";

  async generateTryOn(input: TryOnInput): Promise<TryOnOutput> {
    if (input.garments.length === 0) throw new AiError("IMAGE_UPSTREAM", "Nenhuma peça para vestir.");
    return { imageBase64: input.person.base64, mediaType: input.person.mediaType, model: null };
  }

  /** Devolve a própria foto: o fake não edita imagens. */
  async prepareGarment(photo: ImageInput): Promise<TryOnOutput> {
    return { imageBase64: photo.base64, mediaType: photo.mediaType, model: null };
  }
}

export type ImageEnv = {
  IMAGE_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_IMAGE_MODEL?: string;
  /** Só para testes: aponta o cliente para um servidor que imita a API. */
  GEMINI_BASE_URL?: string;
};

/** Mesma regra do createProvider: sem chave a chamada falha, não cai no fake. */
export function createImageProvider(env: ImageEnv): ImageProvider {
  if (env.IMAGE_PROVIDER === "fake") return new FakeImageProvider();
  if (!env.GEMINI_API_KEY) {
    throw new AiError(
      "IMAGE_NOT_CONFIGURED",
      "GEMINI_API_KEY não está definida. Preencha supabase/functions/.env ou use IMAGE_PROVIDER=fake.",
    );
  }
  return new GeminiImageProvider({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_IMAGE_MODEL || undefined,
    baseUrl: env.GEMINI_BASE_URL || undefined,
  });
}
