import { asOperator, fail } from "@/lib/api";
import { adminClient } from "@/lib/supabase";

/** Body: { mode: "agent" | "human" } and/or { read: true } */
export async function PATCH(request: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const { id } = await ctx.params;
  return asOperator(id, async () => {
    const body = await request.json().catch(() => null);
    const changes: { mode?: string; last_read_at?: string } = {};
    if (body?.mode === "agent" || body?.mode === "human") changes.mode = body.mode;
    else if (body?.mode !== undefined) return fail(400, "Mode must be agent or human.");
    if (body?.read === true) changes.last_read_at = new Date().toISOString();
    if (!Object.keys(changes).length) return fail(400, "Nothing to update.");

    const { data, error } = await adminClient()
      .from("conversations")
      .update(changes)
      .eq("id", id)
      .select("id, mode")
      .maybeSingle();
    if (error) throw error;
    return data ? Response.json(data) : fail(404, "Conversation not found.");
  });
}
