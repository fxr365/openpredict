// The AI providers a learner can use with their own key. All of them answer the same kind of request ("OpenAI-compatible").
import { z } from "zod";

export const PROVIDERS = [
  { id: "openai", name: "OpenAI", base: "https://api.openai.com/v1" },
  { id: "anthropic", name: "Anthropic (Claude)", base: "https://api.anthropic.com/v1" },
  { id: "google", name: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "openrouter", name: "OpenRouter", base: "https://openrouter.ai/api/v1" },
  { id: "opencode", name: "OpenCode Zen", base: "https://opencode.ai/inference/openai/v1" },
  { id: "deepseek", name: "DeepSeek", base: "https://api.deepseek.com/v1" },
  { id: "groq", name: "Groq", base: "https://api.groq.com/openai/v1" },
  { id: "mistral", name: "Mistral", base: "https://api.mistral.ai/v1" },
  { id: "xai", name: "xAI (Grok)", base: "https://api.x.ai/v1" },
  { id: "together", name: "Together AI", base: "https://api.together.xyz/v1" },
] as const;

const plain = /^[\x21-\x7e]*$/;
/** Sent with each request as one header. The key may be empty for a model on the learner's own computer. */
export const OwnS = z.object({ base: z.string().regex(plain).max(300), key: z.string().regex(plain).max(500), model: z.string().regex(plain).max(200) });
export type Own = z.infer<typeof OwnS>;
export const OWN_HEADER = "x-own-ai";
