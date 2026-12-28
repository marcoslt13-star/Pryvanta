import { OllamaProvider } from "./ollama.provider";
import { AiCompletionRequest } from "./ai-provider.interface";

describe("OllamaProvider context window for images", () => {
  const sentBody = async (
    content: AiCompletionRequest["messages"][0]["content"],
  ) => {
    const fetchImpl = jest.fn().mockRejectedValue(new Error("stop here"));
    const provider = new OllamaProvider(
      "http://localhost:11434",
      "qwen3-vl:8b",
      fetchImpl,
    );
    await expect(
      provider.complete({
        systemPrompt: "read",
        messages: [{ role: "user", content }],
        temperature: 0,
      }),
    ).rejects.toThrow("stop here");
    return JSON.parse(fetchImpl.mock.calls[0][1].body);
  };

  it("asks for a larger window when a photo is sent", async () => {
    const body = await sentBody([
      { type: "image", mediaType: "image/jpeg", data: "aGk=" },
    ]);
    expect(body.options).toEqual({ temperature: 0, num_ctx: 16384 });
  });

  it("leaves a text request at the model's default", async () => {
    const body = await sentBody("hello");
    expect(body.options).toEqual({ temperature: 0 });
  });
});
