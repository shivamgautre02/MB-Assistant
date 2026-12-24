import "server-only";
import { generateReply } from "@/lib/ai";
import { quickAnswer, type Menu } from "@/lib/quick-answers";
import { aiReplyLimit } from "@/lib/reply-limits";
import { adminClient } from "@/lib/supabase";
import { MESSAGE_COLUMNS, type Message } from "@/lib/types";
import {
  menuMessage,
  sendWhatsAppMessage,
  splitText,
  toWhatsAppText,
  type IncomingMessage,
  type OutgoingMessage,
} from "@/lib/whatsapp";
import { sendYCloudMessage, usesYCloud, type OwnerMessage } from "@/lib/ycloud";

const HISTORY_LENGTH = 20;

type StoredMessage = { id: string; whatsappId: string; conversationId: string; phone: string };

const deliver = (phone: string, message: OutgoingMessage) =>
  (usesYCloud() ? sendYCloudMessage : sendWhatsAppMessage)(phone, message);

/** Saves an incoming message. Returns null if Meta already delivered it. */
export async function storeIncoming(message: IncomingMessage): Promise<StoredMessage | null> {
  const db = adminClient();
  const { data: conversation, error } = await db
    .from("conversations")
    .upsert(
      { phone: message.from, ...(message.name ? { name: message.name } : {}) },
      { onConflict: "phone" },
    )
    .select("id")
    .single();
  if (error) throw error;

  const { data: rows, error: insertError } = await db
    .from("messages")
    .upsert(
      {
        conversation_id: conversation.id,
        role: "user",
        content: message.content,
        whatsapp_msg_id: message.id,
      },
      { onConflict: "whatsapp_msg_id", ignoreDuplicates: true },
    )
    .select("id");
  if (insertError) throw insertError;
  return rows.length
    ? { id: rows[0].id, whatsappId: message.id, conversationId: conversation.id, phone: message.from }
    : null;
}

/**
 * The owner wrote to someone from the WhatsApp Business app: the AI stays out of
 * that chat from now on, until it is switched back to AI in the dashboard. This
 * also covers people the owner wrote to first.
 */
export async function storeOwnerMessage(message: OwnerMessage) {
  const db = adminClient();
  const { data: known, error: knownError } = await db
    .from("messages")
    .select("id")
    .eq("whatsapp_msg_id", message.id)
    .maybeSingle();
  if (knownError) throw knownError;
  if (known) return;

  const { data: conversation, error } = await db
    .from("conversations")
    .upsert(
      { phone: message.to, mode: "human", last_read_at: new Date().toISOString() },
      { onConflict: "phone" },
    )
    .select("id")
    .single();
  if (error) throw error;

  const { error: insertError } = await db.from("messages").upsert(
    {
      conversation_id: conversation.id,
      role: "assistant",
      sent_by: "human",
      content: message.content,
      whatsapp_msg_id: message.id,
    },
    { onConflict: "whatsapp_msg_id", ignoreDuplicates: true },
  );
  if (insertError) throw insertError;
}

/**
 * True while the AI should still answer this message: the conversation is in
 * agent mode, and nothing newer (a follow-up or a human reply) has arrived.
 */
async function shouldReply({ id, conversationId }: StoredMessage) {
  const db = adminClient();
  const [conversation, latest] = await Promise.all([
    db.from("conversations").select("mode").eq("id", conversationId).single(),
    db
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(1)
      .single(),
  ]);
  if (conversation.error) throw conversation.error;
  if (latest.error) throw latest.error;
  return conversation.data.mode === "agent" && latest.data.id === id;
}

export async function replyWithAI(message: StoredMessage) {
  if (!(await shouldReply(message))) return;

  const limit = await aiReplyLimit(message.conversationId);
  if (limit) {
    console.warn("AI reply limit reached, chat handed to a person", message.conversationId, limit);
    await handToPerson(message.conversationId);
    return;
  }

  const { data, error } = await adminClient()
    .from("messages")
    .select("role, content")
    .eq("conversation_id", message.conversationId)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LENGTH);
  if (error) throw error;

  try {
    const history = (data as Pick<Message, "role" | "content">[]).reverse();
    const ready = quickAnswer(history);
    if (ready) console.info("Ready answer used, no AI request", message.conversationId);
    if (ready && "reaction" in ready) {
      // Only a courtesy, so a failure is not worth a person's time.
      await deliver(message.phone, {
        type: "reaction",
        reaction: { message_id: message.whatsappId, emoji: ready.reaction },
      }).catch((e) => console.error("Reaction failed", message.conversationId, e));
      return;
    }
    const reply = ready?.text ?? toWhatsAppText(await generateReply(history));

    // Generating takes seconds: someone may have taken over, or the customer may
    // have written again, in which case that message's own run answers both.
    if (!(await shouldReply(message))) return;
    await sendAndStore(message.conversationId, message.phone, reply, "ai", ready?.menu);
    if (ready?.handOver) await handToPerson(message.conversationId);
  } catch (error) {
    // The customer got no answer (AI busy, out of free requests, or WhatsApp
    // refused): make sure a person sees the chat.
    await handToPerson(message.conversationId).catch((e) => console.error("Hand-over failed", e));
    throw error;
  }
}

/** Switches a chat to Human mode, where it shows as unread in the dashboard. */
async function handToPerson(conversationId: string) {
  const { error } = await adminClient()
    .from("conversations")
    .update({ mode: "human" })
    .eq("id", conversationId)
    .eq("mode", "agent");
  if (error) throw error;
}

/** Sends text, or a menu that `text` describes, saving each part once WhatsApp accepts it. */
export async function sendAndStore(
  conversationId: string,
  phone: string,
  text: string,
  sentBy: "ai" | "human",
  menu?: Menu,
): Promise<Message[]> {
  const saved: Message[] = [];
  for (const part of splitText(text)) {
    const whatsappId = await deliver(phone, menu ? menuMessage(menu) : { type: "text", text: { body: part } });
    const { data, error } = await adminClient()
      .from("messages")
      .insert({
        conversation_id: conversationId,
        role: "assistant",
        sent_by: sentBy,
        content: part,
        whatsapp_msg_id: whatsappId,
      })
      .select(MESSAGE_COLUMNS)
      .single();
    if (error) throw new Error(`Message was sent but could not be saved: ${error.message}`);
    saved.push(data as Message);
  }
  return saved;
}
