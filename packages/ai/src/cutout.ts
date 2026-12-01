import { AiError, type ImageMediaType } from "./provider.ts";

// Remoção de fundo. Quem faz o trabalho é o serviço em apps/image-processing
// (rembg); aqui fica só o cliente HTTP, atrás de uma interface.

export type Cutout = { cutoutBase64: string; thumbnailBase64: string; mediaType: "image/webp" };

export interface BackgroundRemover {
  /** Devolve null quando o serviço não consegue separar a peça do fundo. */
  remove(image: ArrayBuffer, mediaType: ImageMediaType): Promise<Cutout | null>;
}

export class HttpBackgroundRemover implements BackgroundRemover {
  constructor(private readonly options: { url: string; token?: string; timeoutMs?: number }) {}

  async remove(image: ArrayBuffer, mediaType: ImageMediaType): Promise<Cutout | null> {
    let response: Response;
    try {
      response = await fetch(`${this.options.url.replace(/\/+$/, "")}/cutout`, {
        method: "POST",
        headers: {
          "Content-Type": mediaType,
          ...(this.options.token ? { Authorization: `Bearer ${this.options.token}` } : {}),
        },
        body: image,
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 45_000),
      });
    } catch (error) {
      throw new AiError("CUTOUT_UPSTREAM", "Não foi possível falar com o serviço de imagens.", { cause: error });
    }
    // 422: a imagem é válida, mas o recorte não é confiável. Não é erro do serviço.
    if (response.status === 422) return null;
    if (!response.ok) {
      throw new AiError("CUTOUT_UPSTREAM", `O serviço de imagens respondeu ${response.status}.`);
    }
    const body = (await response.json().catch(() => null)) as { cutout?: string; thumbnail?: string } | null;
    if (!body?.cutout || !body.thumbnail) {
      throw new AiError("CUTOUT_UPSTREAM", "O serviço de imagens devolveu uma resposta incompleta.");
    }
    return { cutoutBase64: body.cutout, thumbnailBase64: body.thumbnail, mediaType: "image/webp" };
  }
}

export type CutoutEnv = { CUTOUT_SERVICE_URL?: string; CUTOUT_SERVICE_TOKEN?: string };

/**
 * Sem CUTOUT_SERVICE_URL a remoção de fundo fica desligada e o app mostra a
 * foto original, que é o comportamento previsto para quando o recorte falha.
 */
export function createBackgroundRemover(env: CutoutEnv): BackgroundRemover | null {
  if (!env.CUTOUT_SERVICE_URL) return null;
  return new HttpBackgroundRemover({ url: env.CUTOUT_SERVICE_URL, token: env.CUTOUT_SERVICE_TOKEN || undefined });
}
