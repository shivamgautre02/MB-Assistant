import "server-only";
import OpenAI from "openai";
import { requireEnv } from "@/lib/env";
import { languageHint } from "@/lib/language-hint";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";
import type { Message } from "@/lib/types";

const FORMAT_RULES =
  "Keep replies short, as in a chat. Do not use Markdown headings, tables or links with labels. " +
  "Text such as [image] or [audio] means the customer sent media you cannot open; ask them to describe it in text.";

/** The webhook may run for 60 seconds; the rest is for the database and WhatsApp. */
const TOTAL_MS = 50_000;
/** A model that has not answered by now is dropped for the next one in the list. */
const PER_MODEL_MS = 20_000;
/** With less time than this left, another try is not worth starting. */
const MIN_TRY_MS = 5_000;

/** AI_MODEL is one model id, or several separated by commas, tried in order. */
function models() {
  const list = requireEnv("AI_MODEL")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!list.length) throw new Error("AI_MODEL has no model id");
  return list;
}

/**
 * Asks each model in turn until one answers. OpenRouter's own fallback list
 * only covers errors, but free models are often just slow, so the app moves on
 * by itself after PER_MODEL_MS too.
 */
export async function generateReply(history: Pick<Message, "role" | "content">[]) {
  const openrouter = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: requireEnv("OPENROUTER_API_KEY"),
    maxRetries: 0,
  });
  const hint = languageHint(history);
  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: "system", content: `${SYSTEM_PROMPT}\n\n${FORMAT_RULES}` },
    ...history.map(({ role, content }) => ({ role, content })),
    // Last, because small models follow what they read most recently.
    ...(hint ? [{ role: "system" as const, content: hint }] : []),
  ];
  const deadline = Date.now() + TOTAL_MS;
  const list = models();
  let lastError: unknown;

  for (const [i, model] of list.entries()) {
    const left = deadline - Date.now();
    if (left < MIN_TRY_MS) break;
    const isLast = i === list.length - 1;
    try {
      const completion = await openrouter.chat.completions.create(
        // max_tokens leaves room for models that think before answering. Paid
        // models set credit aside for this many tokens, so keep it modest.
        { model, max_tokens: 2000, messages },
        { timeout: isLast ? left : Math.min(PER_MODEL_MS, left) },
      );
      const text = completion.choices?.[0]?.message?.content?.trim();
      if (text) return text;
      throw new Error("returned an empty reply");
    } catch (error) {
      lastError = error;
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`AI model ${model} failed${isLast ? "" : ", trying the next one"}:`, reason);
    }
  }
  throw lastError;
}
