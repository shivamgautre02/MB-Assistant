import "server-only";
import { operatorClient } from "@/lib/supabase-server";

export const fail = (status: number, error: string) => Response.json({ error }, { status });

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Runs a dashboard API handler for signed-in operators only. */
export async function asOperator(
  id: string | null,
  handler: (supabase: NonNullable<Awaited<ReturnType<typeof operatorClient>>>) => Promise<Response>,
) {
  try {
    const supabase = await operatorClient();
    if (!supabase) return fail(401, "Please sign in again.");
    if (id !== null && !UUID.test(id)) return fail(404, "Conversation not found.");
    return await handler(supabase);
  } catch (error) {
    console.error(error);
    return fail(500, "Something went wrong. Please try again.");
  }
}
