import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { can, canViewMember } from "@/lib/auth/rbac";
import { listMembers, countMembers, getChurches, getNetworkLeaders } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface } from "@/components/ui/surface";
import { MemberGrid } from "@/components/members/member-grid";
import { MemberFilters } from "@/components/members/member-filters";
import type { Member, Church, NetworkLeader } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!canViewMember(user.role_key)) redirect("/dashboard");

  const sp = await searchParams;
  const search = sp.q ?? "";
  const churchId = sp.church_id ?? "";
  const leaderId = sp.leader_id ?? "";
  const status = sp.status ?? "";

  // Role scoping: church admins locked to their campus.
  const isGlobal = can(user.role_key, "members:view_global");
  const scopeChurchId = !isGlobal && can(user.role_key, "members:view_church") && user.church_id ? user.church_id : churchId;

  const query = {
    search: search || undefined,
    church_id: scopeChurchId || undefined,
    network_leader_id: leaderId || undefined,
    membership_status: status || undefined,
    limit: 60,
    offset: 0,
  };
  const [members, total, churches, leaders] = await Promise.all([
    listMembers(query),
    countMembers(query),
    isGlobal ? getChurches() : Promise.resolve([]),
    getNetworkLeaders(),
  ]) as [Member[], number, Church[], NetworkLeader[]];

  return (
    <>
      <PageHeader
        title="Members"
        description={`${total.toLocaleString()} ${total === 1 ? "member" : "members"} found`}
      />

      <MemberFilters
        search={search}
        churchId={scopeChurchId}
        leaderId={leaderId}
        status={status}
        churches={churches}
        leaders={leaders}
        isGlobal={isGlobal}
      />

      <div className="mt-4">
        {members.length === 0 ? (
          <Surface className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
              <Search className="h-7 w-7 text-muted-foreground" />
            </div>
            <p className="mt-4 text-base font-semibold">No members found</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              {search || churchId || status
                ? "Try adjusting your search or filters."
                : "Members will appear here once imported."}
            </p>
          </Surface>
        ) : (
          <MemberGrid members={members} />
        )}
      </div>

      {/* Light footer hint when more pages exist */}
      {total > members.length && (
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Showing {members.length} of {total.toLocaleString()}. Refine your search to narrow results.
        </p>
      )}
    </>
  );
}
