import { AiCompletionRequest } from "./ai-provider.interface";
import { AnthropicProvider } from "./anthropic.provider";
import { OpenAiProvider } from "./openai.provider";

const anthropicCreate = jest.fn();
const openAiCreate = jest.fn();

jest.mock("@anthropic-ai/sdk", () => ({
  __esModule: true,
  default: jest
    .fn()
    .mockImplementation(() => ({ messages: { create: anthropicCreate } })),
}));

jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    chat: { completions: { create: openAiCreate } },
  })),
}));

const request: AiCompletionRequest = {
  systemPrompt: "Read the slip",
  messages: [
    {
      role: "user",
      content: [
        { type: "image", mediaType: "image/jpeg", data: "QUJD" },
        { type: "text", text: "What was paid?" },
      ],
    },
  ],
};

/** A one-shot completion reads a photo only if the photo is in the request. */
describe("complete() with an image", () => {
  it("sends the image to Anthropic", async () => {
    anthropicCreate.mockResolvedValue({
      content: [{ type: "text", text: "{}" }],
      usage: { input_tokens: 1, output_tokens: 1 },
      model: "claude-haiku-5-5",
    });

    await new AnthropicProvider("k", "claude-haiku-5-5").complete(request);

    expect(anthropicCreate.mock.calls[0][0].messages[0].content).toEqual([
      {
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: "QUJD" },
      },
      { type: "text", text: "What was paid?" },
    ]);
  });

  it("sends the image to OpenAI", async () => {
    openAiCreate.mockResolvedValue({
      choices: [{ message: { content: "{}" } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
      model: "gpt-4o",
    });

    await new OpenAiProvider("k", "gpt-4o").complete(request);

    expect(openAiCreate.mock.calls[0][0].messages[1].content).toEqual([
      {
        type: "image_url",
        image_url: { url: "data:image/jpeg;base64,QUJD" },
      },
      { type: "text", text: "What was paid?" },
    ]);
  });
});
