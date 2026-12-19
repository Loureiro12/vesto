import { AnthropicProvider, type Effort } from "./anthropic.ts";
import { FakeProvider } from "./fake.ts";
import { AiError, type AiProvider } from "./provider.ts";

export * from "./provider.ts";
export * from "./schemas.ts";
export * from "./pipeline.ts";
export * from "./wish.ts";
export * from "./wardrobe-analysis.ts";
export * from "./stores.ts";
export * from "./prompts.ts";
export * from "./image.ts";
export * from "./cutout.ts";
export * from "./cost.ts";
export { AnthropicProvider, DEFAULT_CLASSIFY_MODEL, DEFAULT_LOOKS_MODEL } from "./anthropic.ts";
export { FakeProvider } from "./fake.ts";

export type AiEnv = {
  AI_PROVIDER?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_CLASSIFY_MODEL?: string;
  ANTHROPIC_LOOKS_MODEL?: string;
  ANTHROPIC_LOOKS_EFFORT?: string;
};

/**
 * AI_PROVIDER=fake liga o provedor determinístico. Qualquer outro valor usa a
 * Anthropic e exige ANTHROPIC_API_KEY: sem chave a chamada falha, em vez de
 * cair no fake sem avisar.
 */
export function createProvider(env: AiEnv): AiProvider {
  if (env.AI_PROVIDER === "fake") return new FakeProvider();
  if (!env.ANTHROPIC_API_KEY) {
    throw new AiError(
      "AI_NOT_CONFIGURED",
      "ANTHROPIC_API_KEY não está definida. Preencha supabase/functions/.env ou use AI_PROVIDER=fake.",
    );
  }
  return new AnthropicProvider({
    apiKey: env.ANTHROPIC_API_KEY,
    classifyModel: env.ANTHROPIC_CLASSIFY_MODEL || undefined,
    looksModel: env.ANTHROPIC_LOOKS_MODEL || undefined,
    looksEffort: (env.ANTHROPIC_LOOKS_EFFORT || undefined) as Effort | undefined,
  });
}
