import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";

/**
 * Layout for all authenticated routes.
 * Server-side auth gate: if there's no active session, send to /sign-in.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  return (
    <AppShell user={user}>
      {children}
    </AppShell>
  );
}
