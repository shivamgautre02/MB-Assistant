import { asOperator } from "@/lib/api";

export function GET() {
  return asOperator(null, async (supabase) => {
    const { data, error } = await supabase
      .from("conversation_list")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    return Response.json(data);
  });
}
