import "server-only";
import OpenAI from "openai";
import { requireEnv } from "@/lib/env";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";
import type { Message } from "@/lib/types";

const FORMAT_RULES =
  "Keep replies short, as in a chat. Do not use Markdown headings, tables or links with labels. " +
  "Text such as [image] or [audio] means the customer sent media you cannot open; ask them to describe it in text.";

/**
 * AI_MODEL is one model id, or several separated by commas: OpenRouter then
 * tries them in order when one is busy or down (useful with free models).
 */
function models() {
  const list = requireEnv("AI_MODEL")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!list.length) throw new Error("AI_MODEL has no model id");
  return list;
}

export async function generateReply(history: Pick<Message, "role" | "content">[]) {
  const openrouter = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: requireEnv("OPENROUTER_API_KEY"),
    // Free models can take 10-20 seconds; the webhook may run for 60.
    timeout: 40_000,
    maxRetries: 0,
  });
  const [model, ...fallbacks] = models();
  const params: OpenAI.ChatCompletionCreateParamsNonStreaming & { models?: string[] } = {
    model,
    ...(fallbacks.length ? { models: [model, ...fallbacks] } : {}),
    // Leaves room for models that think before answering. Paid models set
    // credit aside for this many tokens per request, so keep it modest.
    max_tokens: 2000,
    messages: [
      { role: "system", content: `${SYSTEM_PROMPT}\n\n${FORMAT_RULES}` },
      ...history.map(({ role, content }) => ({ role, content })),
    ],
  };
  const completion = await openrouter.chat.completions.create(params);
  const text = completion.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`The AI model ${completion.model ?? model} returned an empty reply`);
  return text;
}
