"use client";

import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase-browser";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-ink"
      onClick={async () => {
        await browserClient().auth.signOut({ scope: "local" });
        router.replace("/login");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
