import "server-only";
import { after } from "next/server";
import { replyWithAI, storeIncoming } from "@/lib/conversations";
import { isIgnoredNumber } from "@/lib/phone";
import type { IncomingMessage } from "@/lib/whatsapp";

/**
 * Saves messages before answering: if saving fails this returns false, and the
 * route's 500 makes the sender try again. The slow AI reply runs after the
 * response, so the sender never waits for it.
 */
export async function receiveMessages(messages: IncomingMessage[]): Promise<boolean> {
  let ok = true;
  for (const message of messages) {
    if (isIgnoredNumber(message.from)) continue;
    try {
      const stored = await storeIncoming(message);
      if (!stored) continue;
      after(async () => {
        try {
          await replyWithAI(stored);
        } catch (error) {
          console.error("AI reply failed", stored.conversationId, error);
        }
      });
    } catch (error) {
      ok = false;
      console.error("Could not save message", message.id, error);
    }
  }
  return ok;
}
