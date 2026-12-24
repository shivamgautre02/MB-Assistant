import type { NextRequest } from "next/server";
import { requireEnv } from "@/lib/env";
import { receiveMessages } from "@/lib/incoming";
import { isValidSignature, parseWebhook } from "@/lib/whatsapp";
import { usesYCloud } from "@/lib/ycloud";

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

  const messages = parseWebhook(JSON.parse(rawBody));
  if (usesYCloud()) {
    // Replies now leave from the YCloud number, so a message to the old number must not be answered.
    if (messages.length) console.warn("Ignored a message sent straight by Meta: YCloud is in use");
    return new Response("OK");
  }
  const ok = await receiveMessages(messages);
  return new Response(ok ? "OK" : "Error", { status: ok ? 200 : 500 });
}
