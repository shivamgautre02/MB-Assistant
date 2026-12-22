import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireEnv } from "@/lib/env";

/** Acts as the signed-in user, so row level security applies. */
export async function serverClient() {
  const store = await cookies();
  return createServerClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Server Components cannot set cookies; proxy.ts refreshes them.
          }
        },
      },
    },
  );
}

/** Returns the caller's client if they are on the operators list, else null. */
export async function operatorClient() {
  const supabase = await serverClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth) return null;
  const { data, error } = await supabase
    .from("operators")
    .select("user_id")
    .eq("user_id", auth.claims.sub)
    .maybeSingle();
  if (error) throw error;
  return data ? supabase : null;
}
