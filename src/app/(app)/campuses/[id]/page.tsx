import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Users, User as UserIcon, Calendar, Network } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewMember } from "@/lib/auth/rbac";
import { getChurchById, listMembers, getChurchStats, getNetworkLeaders } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent } from "@/components/ui/surface";
import { StatCard } from "@/components/stat-card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { statusTone } from "@/components/members/member-grid";

export const dynamic = "force-dynamic";

export default async function CampusPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!canViewMember(user.role_key)) redirect("/dashboard");

  const { id } = await params;
  const church = await getChurchById(id);
  if (!church) notFound();

  const [stats, members, allLeaders] = await Promise.all([
    getChurchStats(id),
    listMembers({ church_id: id, limit: 50 }),
    getNetworkLeaders(),
  ]);
  const leaders = allLeaders.filter((l) => l.church_id === id);

  return (
    <>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href="/campuses"><ArrowLeft className="h-4 w-4" /> Campuses</Link>
        </Button>
      </div>

      <PageHeader
        title={church.name}
        description={`${church.city_name}, ${church.province_name}, ${church.country_name}`}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Members" value={stats.total_members} icon={Users} tone="primary" />
        <StatCard label="Active" value={stats.active_members} icon={UserIcon} tone="success" />
        <StatCard label="Attended (week)" value={stats.attendance_this_week} icon={Calendar} tone="warning" />
        <StatCard label="Leaders" value={leaders.length} icon={Network} tone="danger" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Members</SurfaceTitle>
            <Badge variant="muted">{stats.total_members}</Badge>
          </SurfaceHeader>
          <SurfaceContent className="px-2 py-2">
            {members.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No members at this campus.</p>
            ) : (
              <ul className="divide-y divide-border">
                {members.map((m) => (
                  <li key={m.id}>
                    <Link href={`/members/${m.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted">
                      <Avatar name={m.full_name} src={m.photo_url} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{m.full_name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {m.network ? `${m.network} · ` : ""}{m.network_leader_name ?? "No leader"}
                        </div>
                      </div>
                      <Badge variant={statusTone(m.membership_status)}>{m.membership_status ?? "—"}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {stats.total_members > members.length && (
              <div className="border-t border-border p-3 text-center">
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/members?church_id=${id}`}>View all {stats.total_members} members</Link>
                </Button>
              </div>
            )}
          </SurfaceContent>
        </Surface>

        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Network Leaders</SurfaceTitle>
            <Badge variant="muted">{leaders.length}</Badge>
          </SurfaceHeader>
          <SurfaceContent className="px-2 py-2">
            {leaders.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No leaders assigned.</p>
            ) : (
              <ul className="divide-y divide-border">
                {leaders.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar name={l.full_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{l.full_name}</div>
                      <div className="truncate text-xs text-muted-foreground">{l.network ?? "Network"}</div>
                    </div>
                    <Badge variant="outline">{l.disciple_count} disciples</Badge>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceContent>
        </Surface>
      </div>
    </>
  );
}
