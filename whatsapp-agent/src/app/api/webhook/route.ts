import { after, type NextRequest } from "next/server";
import { replyWithAI, storeIncoming } from "@/lib/conversations";
import { requireEnv } from "@/lib/env";
import { isValidSignature, parseWebhook } from "@/lib/whatsapp";

export const maxDuration = 60;

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (
    params.get("hub.mode") === "subscribe" &&
    params.get("hub.verify_token") === requireEnv("WHATSAPP_VERIFY_TOKEN")
  ) {
    return new Response(params.get("hub.challenge") ?? "", {
      headers: { "Content-Type": "text/plain" },
    });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!isValidSignature(rawBody, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  // Save before answering: if saving fails, the 500 makes Meta try again. The
  // slow AI reply runs after the response so Meta never waits for it.
  let failed = false;
  for (const message of parseWebhook(JSON.parse(rawBody))) {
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
      failed = true;
      console.error("Could not save message", message.id, error);
    }
  }
  return new Response(failed ? "Error" : "OK", { status: failed ? 500 : 200 });
}
