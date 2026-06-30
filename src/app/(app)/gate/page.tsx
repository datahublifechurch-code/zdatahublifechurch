import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { getChurchById } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { GateKeeper } from "@/components/gate/gate-keeper";
import { Surface } from "@/components/ui/surface";
import { ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function GatePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!can(user.role_key, "attendance:checkin")) {
    return (
      <>
        <PageHeader title="Gate Keeper" />
        <Surface className="flex flex-col items-center justify-center py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-warning-soft text-warning">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <p className="mt-4 text-base font-semibold">Access restricted</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Your role doesn&apos;t have check-in permission. Contact an administrator if you need Gate Keeper access.
          </p>
        </Surface>
      </>
    );
  }

  const church = user.church_id ? await getChurchById(user.church_id) : null;

  return (
    <>
      <PageHeader
        title="Gate Keeper"
        description={church ? `Checking in members at ${church.name}` : "Live attendance scanning"}
      />
      <GateKeeper churchId={user.church_id} churchName={church?.name ?? null} />
    </>
  );
}
