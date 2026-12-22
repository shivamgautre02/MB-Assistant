import { asOperator, fail } from "@/lib/api";
import { sendAndStore } from "@/lib/conversations";

export const maxDuration = 60;

export async function POST(request: Request, ctx: RouteContext<"/api/conversations/[id]/send">) {
  const { id } = await ctx.params;
  return asOperator(id, async (supabase) => {
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) return fail(400, "Write a message first.");

    const { data, error } = await supabase
      .from("conversations")
      .select("phone")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return fail(404, "Conversation not found.");

    try {
      return Response.json(await sendAndStore(id, data.phone, text, "human"));
    } catch (sendError) {
      console.error("Manual send failed", id, sendError);
      return fail(502, sendError instanceof Error ? sendError.message : "WhatsApp did not accept the message.");
    }
  });
}
