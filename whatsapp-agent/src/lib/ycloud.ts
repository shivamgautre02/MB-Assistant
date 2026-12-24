import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/lib/env";
import { phoneDigits } from "@/lib/phone";
import { contentOf, type IncomingMessage, type OutgoingMessage, type RawMessage } from "@/lib/whatsapp";

/**
 * YCloud connects a number that stays in use in the WhatsApp Business app
 * ("coexistence"), which Meta only allows through a partner. With
 * YCLOUD_API_KEY set, the app receives and sends through YCloud instead of
 * talking to Meta directly.
 */
export const usesYCloud = () => Boolean(process.env.YCLOUD_API_KEY);

/** A message the owner sent from the WhatsApp Business app or WhatsApp Web. */
export type OwnerMessage = { id: string; to: string; content: string };

type YCloudMessage = RawMessage & { wamid?: string; to?: string; customerProfile?: { name?: string } };
type YCloudEvent = {
  type?: string;
  whatsappInboundMessage?: YCloudMessage;
  whatsappMessage?: YCloudMessage & { status?: string; errorCode?: string; errorMessage?: string };
};

/** Header: "t=<unix seconds>,s=<hex HMAC of 't.body'>". Old events are fine: a repeated message id is ignored. */
export function isValidYCloudSignature(rawBody: string, header: string | null) {
  const secret = process.env.YCLOUD_WEBHOOK_SECRET?.trim();
  const time = header?.match(/(?:^|,)\s*t=(\d+)/)?.[1];
  const signature = header?.match(/(?:^|,)\s*s=([0-9a-f]{64})(?:,|$)/i)?.[1];
  if (!secret || !time || !signature) return false;
  const expected = createHmac("sha256", secret).update(`${time}.${rawBody}`).digest();
  return timingSafeEqual(Buffer.from(signature, "hex"), expected);
}

/** Splits an event into a customer's message or the owner's own message. */
export function parseYCloudEvent(event: YCloudEvent): { incoming?: IncomingMessage; owner?: OwnerMessage } {
  const ourNumber = phoneDigits(requireEnv("YCLOUD_PHONE_NUMBER"));

  if (event.type === "whatsapp.inbound_message.received") {
    const m = event.whatsappInboundMessage;
    if (!m?.from || phoneDigits(m.to) !== ourNumber) {
      console.warn("Ignored YCloud message without a sender or for another number", m?.id);
      return {};
    }
    const content = contentOf(m);
    if (!content) return {};
    return { incoming: { id: m.wamid ?? m.id, from: phoneDigits(m.from), name: m.customerProfile?.name, content } };
  }

  const m = event.whatsappMessage;
  if (event.type === "whatsapp.smb.message.echoes") {
    const to = phoneDigits(m?.to);
    if (!m || !to || to === ourNumber || phoneDigits(m.from) !== ourNumber) return {};
    const content = contentOf(m);
    return content ? { owner: { id: m.wamid ?? m.id, to, content } } : {};
  }
  if (event.type === "whatsapp.message.updated" && m?.status === "failed") {
    console.error("WhatsApp delivery failed", m.wamid ?? m.id, m.errorCode, m.errorMessage);
  }
  return {};
}

/** Sends one message and returns its WhatsApp message id. */
export async function sendYCloudMessage(to: string, message: OutgoingMessage): Promise<string | null> {
  const res = await fetch("https://api.ycloud.com/v2/whatsapp/messages/sendDirectly", {
    method: "POST",
    headers: { "X-API-Key": requireEnv("YCLOUD_API_KEY").trim(), "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `+${phoneDigits(requireEnv("YCLOUD_PHONE_NUMBER"))}`,
      to: `+${to}`,
      ...message,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status === "failed") {
    const error = data?.error;
    throw new Error(
      error?.whatsappApiError?.message ?? error?.message ?? data?.errorMessage ?? `YCloud returned ${res.status}`,
    );
  }
  return data?.wamid ?? data?.id ?? null;
}
