import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/lib/env";
import type { Menu } from "@/lib/quick-answers";

const MAX_LENGTH = 4096; // WhatsApp's limit for one text message

export type IncomingMessage = {
  id: string;
  from: string;
  name?: string;
  content: string;
};

type WebhookPayload = {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: RawMessage[];
        statuses?: { id: string; status: string; errors?: unknown }[];
      };
    }[];
  }[];
};

export type RawMessage = {
  id: string;
  from?: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
};

export function isValidSignature(rawBody: string, header: string | null) {
  const expected = createHmac("sha256", requireEnv("META_APP_SECRET")).update(rawBody).digest();
  const received = Buffer.from(header?.replace(/^sha256=/, "") ?? "", "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Text of a message, or a "[image]"-style placeholder for media. */
export function contentOf(m: RawMessage): string | null {
  if (["reaction", "system", "unsupported", "edit", "revoke"].includes(m.type)) return null;
  const text =
    m.text?.body ??
    m.button?.text ??
    m.interactive?.button_reply?.title ??
    m.interactive?.list_reply?.title;
  if (text) return text;
  const detail = m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? m.document?.filename;
  return detail ? `[${m.type}] ${detail}` : `[${m.type}]`;
}

export function parseWebhook(payload: WebhookPayload): IncomingMessage[] {
  const result: IncomingMessage[] = [];
  for (const { value } of (payload.entry ?? []).flatMap((e) => e.changes ?? [])) {
    if (!value) continue;
    for (const s of value.statuses ?? []) {
      if (s.status === "failed") console.error("WhatsApp delivery failed", s.id, JSON.stringify(s.errors));
    }
    const numberId = value.metadata?.phone_number_id;
    if (numberId && numberId !== process.env.WHATSAPP_PHONE_NUMBER_ID) {
      if (value.messages) console.warn("Ignored message for another phone number id", numberId);
      continue;
    }
    for (const m of value.messages ?? []) {
      if (!m.from) {
        console.warn("Ignored message without a phone number", m.id);
        continue;
      }
      const content = contentOf(m);
      if (!content) continue;
      const contact = value.contacts?.find((c) => c.wa_id === m.from) ?? value.contacts?.[0];
      result.push({ id: m.id, from: m.from, name: contact?.profile?.name, content });
    }
  }
  return result;
}

/** Turns common Markdown from AI models into WhatsApp formatting. */
export function toWhatsAppText(text: string) {
  return text
    .replace(/^#{1,6}\s+(.+)$/gm, (_, t: string) => `*${t.replace(/\*\*/g, "").trim()}*`)
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/~~(.+?)~~/g, "~$1~")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) =>
      label === url ? url : `${label}: ${url}`,
    )
    .trim();
}

/** Splits long text at paragraph, line or word breaks. */
export function splitText(text: string, max = MAX_LENGTH): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const cut = [head.lastIndexOf("\n\n"), head.lastIndexOf("\n"), head.lastIndexOf(" ")].find(
      (i) => i > max / 2,
    );
    parts.push(rest.slice(0, cut ?? max).trimEnd());
    rest = rest.slice(cut ?? max).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** The part of a message that Meta and YCloud write the same way. */
export type OutgoingMessage =
  | { type: "text"; text: { body: string } }
  | { type: "reaction"; reaction: { message_id: string; emoji: string } }
  | {
      type: "interactive";
      interactive: { body: { text: string } } & (
        | { type: "list"; action: { button: string; sections: { rows: { id: string; title: string }[] }[] } }
        | { type: "button"; action: { buttons: { type: "reply"; reply: { id: string; title: string } }[] } }
      );
    };

export function menuMessage({ body, button, options }: Menu): OutgoingMessage {
  const rows = options.map((title, i) => ({ id: `option-${i + 1}`, title }));
  return {
    type: "interactive",
    interactive: button
      ? { type: "list", body: { text: body }, action: { button, sections: [{ rows }] } }
      : { type: "button", body: { text: body }, action: { buttons: rows.map((reply) => ({ type: "reply", reply })) } },
  };
}

/** Sends one message and returns its WhatsApp message id. */
export async function sendWhatsAppMessage(to: string, message: OutgoingMessage): Promise<string | null> {
  const version = process.env.WHATSAPP_API_VERSION || "v22.0";
  const token = requireEnv("WHATSAPP_ACCESS_TOKEN").trim();
  // A token pasted together with other lines would otherwise fail with an error that prints it.
  if (/\s/.test(token)) {
    throw new Error("WHATSAPP_ACCESS_TOKEN contains a space or line break. Paste only the token.");
  }
  const res = await fetch(
    `https://graph.facebook.com/${version}/${requireEnv("WHATSAPP_PHONE_NUMBER_ID").trim()}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", to, ...message }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? `WhatsApp API returned ${res.status}`);
  return data?.messages?.[0]?.id ?? null;
}
