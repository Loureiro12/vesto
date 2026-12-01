import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
  CLASSIFY_SYSTEM,
  CLASSIFY_USER,
  LOOKS_SYSTEM,
  PHOTO_CHECK_SYSTEM,
  PHOTO_CHECK_USER,
  REFERENCE_SYSTEM,
  REFERENCE_USER,
  buildLooksUserMessage,
} from "./prompts.ts";
import {
  AiError,
  type AiCallMeta,
  type AiProvider,
  type ClassifyInput,
  type ProposeLooksInput,
} from "./provider.ts";
import {
  AiClassificationSchema,
  AiLooksSchema,
  AiPhotoCheckSchema,
  AiReferenceSchema,
  type AiClassification,
  type AiLooks,
  type AiPhotoCheck,
  type AiReference,
} from "./schemas.ts";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export type AnthropicProviderOptions = {
  apiKey: string;
  /** Haiku para classificação e Sonnet para looks, como define o handoff (seção 2). */
  classifyModel?: string;
  looksModel?: string;
  /** Esforço da geração de looks. "low" mira a meta de P95 abaixo de 15 s. */
  looksEffort?: Effort;
};

export const DEFAULT_CLASSIFY_MODEL = "claude-haiku-5-5";
export const DEFAULT_LOOKS_MODEL = "claude-sonnet-5-5";

type FinishedMessage = {
  stop_reason: string | null;
  stop_details?: { category?: string | null } | null;
};

function assertFinished(message: FinishedMessage): void {
  if (message.stop_reason === "refusal") {
    const category = message.stop_details?.category ?? "sem categoria";
    throw new AiError("AI_REFUSED", `O modelo recusou a solicitação (${category}).`);
  }
  if (message.stop_reason === "max_tokens") {
    throw new AiError("AI_TRUNCATED", "A resposta do modelo foi cortada por max_tokens.");
  }
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AiError("AI_AUTH", "A chave da Anthropic foi recusada.", { cause: error });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AiError("AI_RATE_LIMITED", "Limite de requisições da Anthropic atingido.", { cause: error });
  }
  if (error instanceof Anthropic.APIError) {
    return new AiError("AI_UPSTREAM", `Erro ${error.status ?? "de rede"} na API da Anthropic: ${error.message}`, {
      cause: error,
    });
  }
  return new AiError("AI_UPSTREAM", error instanceof Error ? error.message : String(error), { cause: error });
}

export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic";
  private readonly client: Anthropic;
  private readonly classifyModel: string;
  private readonly looksModel: string;
  private readonly looksEffort: Effort;

  constructor(options: AnthropicProviderOptions) {
    this.client = new Anthropic({ apiKey: options.apiKey });
    this.classifyModel = options.classifyModel ?? DEFAULT_CLASSIFY_MODEL;
    this.looksModel = options.looksModel ?? DEFAULT_LOOKS_MODEL;
    this.looksEffort = options.looksEffort ?? "low";
  }

  async classifyItem(input: ClassifyInput): Promise<AiCallMeta & { output: AiClassification }> {
    try {
      const message = await this.client.messages.parse({
        model: this.classifyModel,
        max_tokens: 4000,
        system: CLASSIFY_SYSTEM,
        output_config: { effort: "low", format: zodOutputFormat(AiClassificationSchema) },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: input.mediaType, data: input.imageBase64 },
              },
              { type: "text", text: CLASSIFY_USER },
            ],
          },
        ],
      });
      assertFinished(message);
      if (!message.parsed_output) {
        throw new AiError("AI_INVALID_OUTPUT", "A classificação não veio no formato esperado.");
      }
      return {
        output: message.parsed_output,
        model: message.model,
        usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
      };
    } catch (error) {
      throw toAiError(error);
    }
  }

  async checkPersonPhoto(input: ClassifyInput): Promise<AiCallMeta & { output: AiPhotoCheck }> {
    try {
      const message = await this.client.messages.parse({
        model: this.classifyModel,
        max_tokens: 2000,
        system: PHOTO_CHECK_SYSTEM,
        output_config: { effort: "low", format: zodOutputFormat(AiPhotoCheckSchema) },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: input.mediaType, data: input.imageBase64 },
              },
              { type: "text", text: PHOTO_CHECK_USER },
            ],
          },
        ],
      });
      assertFinished(message);
      if (!message.parsed_output) {
        throw new AiError("AI_INVALID_OUTPUT", "A verificação da foto não veio no formato esperado.");
      }
      return {
        output: message.parsed_output,
        model: message.model,
        usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
      };
    } catch (error) {
      throw toAiError(error);
    }
  }

  async analyzeReference(input: ClassifyInput): Promise<AiCallMeta & { output: AiReference }> {
    try {
      const message = await this.client.messages.parse({
        model: this.classifyModel,
        max_tokens: 3000,
        system: REFERENCE_SYSTEM,
        output_config: { effort: "low", format: zodOutputFormat(AiReferenceSchema) },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: input.mediaType, data: input.imageBase64 },
              },
              { type: "text", text: REFERENCE_USER },
            ],
          },
        ],
      });
      assertFinished(message);
      if (!message.parsed_output) {
        throw new AiError("AI_INVALID_OUTPUT", "A análise da referência não veio no formato esperado.");
      }
      return {
        output: message.parsed_output,
        model: message.model,
        usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
      };
    } catch (error) {
      throw toAiError(error);
    }
  }

  async proposeLooks(input: ProposeLooksInput): Promise<AiCallMeta & { output: AiLooks }> {
    try {
      // Fallback do lado do servidor: se o classificador de segurança recusar um
      // pedido legítimo, a própria API refaz a chamada em outro modelo.
      const message = await this.client.beta.messages.parse({
        model: this.looksModel,
        max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: LOOKS_SYSTEM,
        output_config: { effort: this.looksEffort, format: betaZodOutputFormat(AiLooksSchema) },
        messages: [{ role: "user", content: buildLooksUserMessage(input) }],
      });
      assertFinished(message);
      if (!message.parsed_output) {
        throw new AiError("AI_INVALID_OUTPUT", "Os looks não vieram no formato esperado.");
      }
      return {
        output: message.parsed_output,
        model: message.model,
        usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
      };
    } catch (error) {
      throw toAiError(error);
    }
  }
}
