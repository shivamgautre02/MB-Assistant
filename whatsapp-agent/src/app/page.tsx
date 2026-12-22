import { redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { SignOutButton } from "@/components/sign-out-button";
import { operatorClient, serverClient } from "@/lib/supabase-server";

export default async function Home() {
  if (await operatorClient()) return <Dashboard />;

  const { data } = await (await serverClient()).auth.getClaims();
  if (!data) redirect("/login");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 p-6">
      <h1 className="text-xl font-semibold">This account has no access yet</h1>
      <p className="text-muted">
        You are signed in as {String(data.claims.email ?? "an unknown user")}, but this account is not
        on the operators list. Add it by following the “Create your login” step in the README.
      </p>
      <SignOutButton />
    </main>
  );
}
