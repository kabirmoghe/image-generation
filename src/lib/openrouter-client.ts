import { OpenRouter } from "@openrouter/sdk";

let clientInstance: OpenRouter | null = null;

export function getOpenRouterClient(apiKey?: string): OpenRouter {
  const key = apiKey || process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is required");

  if (!clientInstance) {
    clientInstance = new OpenRouter({ apiKey: key });
  }
  return clientInstance;
}
