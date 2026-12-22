import "server-only";
import { adminClient } from "@/lib/supabase";

// India has no daylight saving, so its offset from UTC is always 5:30.
const IST_OFFSET_MS = 330 * 60 * 1000;

function limitFromEnv(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** Start of the current month in UTC, and in India. Both months are counted. */
function monthStarts(now = Date.now()) {
  const utc = new Date(now);
  const india = new Date(now + IST_OFFSET_MS);
  return [
    new Date(Date.UTC(utc.getUTCFullYear(), utc.getUTCMonth(), 1)),
    new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), 1) - IST_OFFSET_MS),
  ];
}

async function countAiReplies(since: Date, conversationId?: string) {
  let query = adminClient()
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("sent_by", "ai")
    .gte("created_at", since.toISOString());
  if (conversationId) query = query.eq("conversation_id", conversationId);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

/**
 * Why the AI must not answer this chat now, or null when it may. Stops two bots
 * answering each other forever, and keeps the month within the free replies.
 * Messages sent by a person from the dashboard are never limited.
 */
export async function aiReplyLimit(conversationId: string): Promise<string | null> {
  const perChat = limitFromEnv("AI_MAX_REPLIES_PER_CHAT", 10);
  const minutes = limitFromEnv("AI_CHAT_WINDOW_MINUTES", 10);
  const perMonth = limitFromEnv("AI_MAX_REPLIES_PER_MONTH", 1000);

  const [recent, ...monthly] = await Promise.all([
    countAiReplies(new Date(Date.now() - minutes * 60_000), conversationId),
    ...monthStarts().map((start) => countAiReplies(start)),
  ]);
  if (recent >= perChat) return `${recent} AI replies in this chat in the last ${minutes} minutes`;
  const used = Math.max(...monthly);
  if (used >= perMonth) return `${used} AI replies this month (limit ${perMonth})`;
  return null;
}
