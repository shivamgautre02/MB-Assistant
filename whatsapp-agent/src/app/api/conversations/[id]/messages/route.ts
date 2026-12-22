import type { NextRequest } from "next/server";
import { asOperator } from "@/lib/api";
import { MESSAGE_COLUMNS, MESSAGE_PAGE_SIZE } from "@/lib/types";

/** Newest page of messages, oldest first. ?before=<created_at> pages back. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/conversations/[id]/messages">) {
  const { id } = await ctx.params;
  return asOperator(id, async (supabase) => {
    let query = supabase
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_PAGE_SIZE);
    const before = request.nextUrl.searchParams.get("before");
    if (before) query = query.lt("created_at", before);
    const { data, error } = await query;
    if (error) throw error;
    return Response.json(data.reverse());
  });
}
