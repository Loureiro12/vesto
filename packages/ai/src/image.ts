import type { Slot } from "@vesto/domain";
import { AiError, type ImageMediaType } from "./provider.ts";

// Geração da prévia do provador. O Claude não gera imagens, então esta parte
// usa outro fornecedor, atrás de uma interface para poder trocar.

export type ImageInput = { base64: string; mediaType: ImageMediaType };

export type TryOnInput = {
  person: ImageInput;
  garments: (ImageInput & { slot: Slot; name: string })[];
};

export type TryOnOutput = { imageBase64: string; mediaType: ImageMediaType; model: string | null };

export interface ImageProvider {
  readonly name: "gemini" | "fake";
  generateTryOn(input: TryOnInput): Promise<TryOnOutput>;
}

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
- Keep the person's face, hair, skin tone, body shape, proportions and pose exactly as in image 1. Do not slim, enlarge, retouch or beautify them.
- Keep the background, framing and lighting of image 1.
- Reproduce each garment faithfully: same colour, pattern, fabric texture, collar, buttons and length as in its photo. Do not restyle it or add logos, text or accessories that are not in the list.
- Fit the garments naturally to the person's body and pose, with realistic folds and shadows. Show the whole body, from head to shoes.

Return a single photorealistic image and no text.`;
}

export type GeminiImageOptions = { apiKey: string; model?: string };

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

  constructor(options: GeminiImageOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? DEFAULT_IMAGE_MODEL;
  }

  async generateTryOn(input: TryOnInput): Promise<TryOnOutput> {
    const images = [input.person, ...input.garments];
    let response: Response;
    try {
      response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model: this.model,
          input: [
            { type: "text", text: buildTryOnPrompt(input.garments) },
            ...images.map((image) => ({ type: "image", mime_type: image.mediaType, data: image.base64 })),
          ],
          response_format: { type: "image", mime_type: "image/jpeg", image_size: "1K" },
        }),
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
}

export type ImageEnv = { IMAGE_PROVIDER?: string; GEMINI_API_KEY?: string; GEMINI_IMAGE_MODEL?: string };

/** Mesma regra do createProvider: sem chave a chamada falha, não cai no fake. */
export function createImageProvider(env: ImageEnv): ImageProvider {
  if (env.IMAGE_PROVIDER === "fake") return new FakeImageProvider();
  if (!env.GEMINI_API_KEY) {
    throw new AiError(
      "IMAGE_NOT_CONFIGURED",
      "GEMINI_API_KEY não está definida. Preencha supabase/functions/.env ou use IMAGE_PROVIDER=fake.",
    );
  }
  return new GeminiImageProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_IMAGE_MODEL || undefined });
}
