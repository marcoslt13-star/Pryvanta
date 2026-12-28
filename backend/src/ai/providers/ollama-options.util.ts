import type { AiCompletionRequest } from "./ai-provider.interface";

/** The `options` Ollama's `/api/chat` reads, limited to the ones Pryvanta sets. */
interface OllamaOptions {
  temperature?: number;
  num_predict?: number;
  num_ctx?: number;
}

/**
 * Context window requested for a request that carries an image. A photo costs
 * thousands of tokens and Ollama loads a model with 4096 unless told otherwise,
 * refusing the request with a 400.
 */
const OLLAMA_IMAGE_CONTEXT_TOKENS = 16_384;

/**
 * The `options` field of an Ollama request, absent when there is nothing to
 * set. A spread helper so every call builds it the same way.
 *
 * `num_predict` is sent only for a limit the provider's owner chose
 * (`maxTokensIsProviderLimit`). Ollama has no output cap of its own, and the
 * other values a request can carry -- the built-in default, a caller's small
 * fixed size -- would impose one nobody asked for: a local model that thinks
 * first can spend a few hundred tokens before the first word of its answer.
 */
export function ollamaOptionsField(
  request: Pick<
    AiCompletionRequest,
    "temperature" | "maxTokens" | "maxTokensIsProviderLimit"
  > &
    Partial<Pick<AiCompletionRequest, "messages">>,
): { options?: OllamaOptions } {
  const hasImage = request.messages?.some(
    (message) =>
      Array.isArray(message.content) &&
      message.content.some((block) => block.type === "image"),
  );
  const options: OllamaOptions = {
    ...(hasImage && { num_ctx: OLLAMA_IMAGE_CONTEXT_TOKENS }),
    ...(request.temperature !== undefined && {
      temperature: request.temperature,
    }),
    ...(request.maxTokensIsProviderLimit &&
      request.maxTokens !== undefined && { num_predict: request.maxTokens }),
  };
  return Object.keys(options).length > 0 ? { options } : {};
}
