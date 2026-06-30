import { redirect } from "next/navigation";
import { Network, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getNetworkLeaders, listMembers } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent } from "@/components/ui/surface";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function LeadershipPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const leaders = (await getNetworkLeaders()).sort((a, b) => (b.disciple_count ?? 0) - (a.disciple_count ?? 0));
  // Pre-fetch disciples for each leader (parallel) so render stays sync.
  const disciplesByLeader = new Map(
    await Promise.all(
      leaders.map(async (l) => [l.id, await listMembers({ network_leader_id: l.id, limit: 3 })] as const),
    ),
  );
  const totalDisciples = leaders.reduce((s, l) => s + (l.disciple_count ?? 0), 0);
  const activeLeaders = leaders.filter((l) => (l.disciple_count ?? 0) > 0).length;

  return (
    <>
      <PageHeader
        title="Leadership Network"
        description={`${activeLeaders} active leaders shepherding ${totalDisciples.toLocaleString()} members`}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Surface className="p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
            <Network className="h-5 w-5" />
          </div>
          <p className="mt-3 text-2xl font-bold">{leaders.length}</p>
          <p className="text-xs text-muted-foreground">Total Network Leaders</p>
        </Surface>
        <Surface className="p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-soft text-success">
            <Users className="h-5 w-5" />
          </div>
          <p className="mt-3 text-2xl font-bold">{activeLeaders}</p>
          <p className="text-xs text-muted-foreground">Active (with disciples)</p>
        </Surface>
        <Surface className="p-5">
          <p className="mt-7 text-2xl font-bold">{totalDisciples.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground">Members Under Care</p>
        </Surface>
        <Surface className="p-5">
          <p className="mt-7 text-2xl font-bold">
            {activeLeaders ? Math.round(totalDisciples / activeLeaders) : 0}
          </p>
          <p className="text-xs text-muted-foreground">Avg. Members / Leader</p>
        </Surface>
      </div>

      <Surface className="mt-4">
        <SurfaceHeader>
          <SurfaceTitle>Network Leaders</SurfaceTitle>
        </SurfaceHeader>
        <SurfaceContent className="px-2 py-2">
          <ul className="divide-y divide-border">
            {leaders.map((l) => {
                  const disciples = disciplesByLeader.get(l.id) ?? [];
              return (
                <li key={l.id} className="px-3 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={l.full_name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{l.full_name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {[l.network, l.church_name].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <Badge variant="default">{l.disciple_count} {l.disciple_count === 1 ? "member" : "members"}</Badge>
                  </div>
                  {disciples.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-14">
                      {disciples.map((d) => (
                        <span key={d.id} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                          {d.full_name}
                        </span>
                      ))}
                      {(l.disciple_count ?? 0) > 3 && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                          +{(l.disciple_count ?? 0) - 3} more
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </SurfaceContent>
      </Surface>
    </>
  );
}
