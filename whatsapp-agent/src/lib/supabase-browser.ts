import { createBrowserClient } from "@supabase/ssr";

export function browserClient() {
  // Next inlines NEXT_PUBLIC_ values only when they are written out in full.
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
