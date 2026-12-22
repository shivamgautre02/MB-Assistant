import "server-only";
import OpenAI from "openai";
import { requireEnv } from "@/lib/env";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";
import type { Message } from "@/lib/types";

const FORMAT_RULES =
  "Keep replies short, as in a chat. Do not use Markdown headings, tables or links with labels. " +
  "Text such as [image] or [audio] means the customer sent media you cannot open; ask them to describe it in text.";

export async function generateReply(history: Pick<Message, "role" | "content">[]) {
  const openrouter = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: requireEnv("OPENROUTER_API_KEY"),
    timeout: 25_000,
    maxRetries: 1,
  });
  const completion = await openrouter.chat.completions.create({
    model: requireEnv("AI_MODEL"),
    // OpenRouter sets this much credit aside per request, so keep it small.
    max_tokens: 1000,
    messages: [
      { role: "system", content: `${SYSTEM_PROMPT}\n\n${FORMAT_RULES}` },
      ...history.map(({ role, content }) => ({ role, content })),
    ],
  });
  const text = completion.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("The AI model returned an empty reply");
  return text;
}
