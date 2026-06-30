import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Users,
  Church,
  CalendarCheck,
  TrendingUp,
  UserPlus,
  Radio,
  ArrowRight,
  QrCode,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import {
  getGlobalStats,
  getChurchStats,
  getAttendanceTrend,
  getGrowthTrend,
  getCampusBreakdown,
  getStatusBreakdown,
  getRecentAttendance,
  getChurchById,
} from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { TrendArea, GrowthArea, StatusPie, CampusBars } from "@/components/charts";
import { timeAgo, type IconType } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const isGlobal = can(user.role_key, "dashboard:view_global");
  const canAnyChurch = can(user.role_key, "dashboard:view_any_church");

  // Scope: senior admins see global; campus admins see their church; gate
  // keepers/network leaders get pointed to the Gate Keeper.
  if (isGlobal || (canAnyChurch && !user.church_id)) {
    return <GlobalDashboard userName={user.full_name} />;
  }
  if (canAnyChurch && user.church_id) {
    return <ChurchDashboard churchId={user.church_id} />;
  }
  // Gate keeper / network leader / member — a friendly focused landing.
  return <FocusedDashboard userName={user.full_name} />;
}

// ---------------------------------------------------------------------------
// Global dashboard (Super Admin / Senior Pastor / Data Admin)
// ---------------------------------------------------------------------------

async function GlobalDashboard({ userName }: { userName: string }) {
  const [stats, trend, growth, campuses, statusBreakdown, recent] = await Promise.all([
    getGlobalStats(),
    getAttendanceTrend(30),
    getGrowthTrend(90),
    getCampusBreakdown(),
    getStatusBreakdown(),
    getRecentAttendance({ limit: 8 }),
  ]);

  return (
    <>
      <PageHeader
        title={`Welcome, ${userName.split(" ")[0]}`}
        description="A worldwide view of LifeChurch attendance and membership."
        actions={
          <Button asChild variant="primary">
            <Link href="/gate">
              <QrCode className="h-4 w-4" /> Open Gate Keeper
            </Link>
          </Button>
        }
      />

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total Members" value={stats.total_members.toLocaleString()} icon={Users} tone="primary" />
        <StatCard label="Campuses" value={stats.total_churches} icon={Church} tone="success" hint={`${stats.total_countries} countries`} />
        <StatCard label="Attendance Today" value={stats.attendance_today.toLocaleString()} icon={CalendarCheck} tone="warning" hint={`${stats.attendance_this_week.toLocaleString()} this week`} />
        <StatCard label="Live Check-ins" value={stats.live_checkins} icon={Radio} tone="danger" hint="last 10 minutes" />
      </div>

      {/* Charts row */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Surface className="lg:col-span-2">
          <SurfaceHeader>
            <SurfaceTitle>Attendance — last 30 days</SurfaceTitle>
            <Badge variant="muted">{stats.attendance_this_month.toLocaleString()} this month</Badge>
          </SurfaceHeader>
          <SurfaceContent>
            <TrendArea data={trend} />
          </SurfaceContent>
        </Surface>

        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Membership Status</SurfaceTitle>
          </SurfaceHeader>
          <SurfaceContent>
            <StatusPie data={statusBreakdown} height={220} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              {statusBreakdown.slice(0, 4).map((s, i) => (
                <div key={s.status} className="flex items-center gap-1.5 text-xs">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: ["#5b54e0", "#16a34a", "#d97706", "#dc2626"][i] }} />
                  <span className="text-muted-foreground truncate">{s.status}</span>
                  <span className="ml-auto font-semibold">{s.count}</span>
                </div>
              ))}
            </div>
          </SurfaceContent>
        </Surface>
      </div>

      {/* Growth + campuses */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Growth Trend — last 90 days</SurfaceTitle>
            <UserPlus className="h-4 w-4 text-muted-foreground" />
          </SurfaceHeader>
          <SurfaceContent>
            <GrowthArea data={growth} />
          </SurfaceContent>
        </Surface>

        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Top Campuses by Membership</SurfaceTitle>
          </SurfaceHeader>
          <SurfaceContent>
            <CampusBars data={campuses} />
          </SurfaceContent>
        </Surface>
      </div>

      {/* Recent check-ins + campus table */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <RecentCheckins logs={recent} />
        <CampusTable campuses={campuses} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Church-scoped dashboard (Campus Admin)
// ---------------------------------------------------------------------------

async function ChurchDashboard({ churchId }: { churchId: string }) {
  const [church, stats, trend, growth, statusBreakdown, recent] = await Promise.all([
    getChurchById(churchId),
    getChurchStats(churchId),
    getAttendanceTrend(30, churchId),
    getGrowthTrend(90, churchId),
    getStatusBreakdown(churchId),
    getRecentAttendance({ churchId, limit: 8 }),
  ]);

  return (
    <>
      <PageHeader
        title={church?.name ?? "My Campus"}
        description={`${church?.city_name}, ${church?.country_name}`}
        actions={
          <Button asChild variant="primary">
            <Link href="/gate">
              <QrCode className="h-4 w-4" /> Open Gate Keeper
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Campus Members" value={stats.total_members.toLocaleString()} icon={Users} tone="primary" />
        <StatCard label="Active Members" value={stats.active_members.toLocaleString()} icon={TrendingUp} tone="success" />
        <StatCard label="Attendance Today" value={stats.attendance_today.toLocaleString()} icon={CalendarCheck} tone="warning" hint={`${stats.attendance_this_week.toLocaleString()} this week`} />
        <StatCard label="New This Month" value={stats.new_members_this_month} icon={UserPlus} tone="danger" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Surface className="lg:col-span-2">
          <SurfaceHeader>
            <SurfaceTitle>Attendance — last 30 days</SurfaceTitle>
            <Badge variant="muted">{stats.attendance_this_month.toLocaleString()} this month</Badge>
          </SurfaceHeader>
          <SurfaceContent>
            <TrendArea data={trend} />
          </SurfaceContent>
        </Surface>
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Membership Status</SurfaceTitle>
          </SurfaceHeader>
          <SurfaceContent>
            <StatusPie data={statusBreakdown} height={220} />
          </SurfaceContent>
        </Surface>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Membership Growth — 90 days</SurfaceTitle>
          </SurfaceHeader>
          <SurfaceContent>
            <GrowthArea data={growth} />
          </SurfaceContent>
        </Surface>
        <RecentCheckins logs={recent} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Focused dashboard (Gate Keeper / Network Leader / Member)
// ---------------------------------------------------------------------------

function FocusedDashboard({ userName }: { userName: string }) {
  return (
    <>
      <PageHeader title={`Welcome, ${userName.split(" ")[0]}`} description="Get started quickly." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Surface className="p-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-primary">
            <QrCode className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">Run Attendance</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Open the Gate Keeper to scan member QR codes and capture live check-ins.
          </p>
          <Button asChild className="mt-4">
            <Link href="/gate">Open Gate Keeper <ArrowRight className="h-4 w-4" /></Link>
          </Button>
        </Surface>
        <Surface className="p-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-success-soft text-success">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">Browse Members</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Look up members, view profiles, and check attendance history.
          </p>
          <Button asChild variant="outline" className="mt-4">
            <Link href="/members">View Directory <ArrowRight className="h-4 w-4" /></Link>
          </Button>
        </Surface>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Shared widgets
// ---------------------------------------------------------------------------

function RecentCheckins({ logs }: { logs: Awaited<ReturnType<typeof getRecentAttendance>> }) {
  return (
    <Surface>
      <SurfaceHeader>
        <SurfaceTitle>Recent Check-ins</SurfaceTitle>
        <Badge variant="muted">{logs.length}</Badge>
      </SurfaceHeader>
      <SurfaceContent className="px-2 py-2">
        {logs.length === 0 ? (
          <EmptyState
            icon={Radio}
            title="No check-ins yet"
            desc="Attendance will appear here as members check in at the gate."
          />
        ) : (
          <ul className="divide-y divide-border">
            {logs.map((log) => (
              <li key={log.id} className="flex items-center gap-3 px-3 py-2.5">
                <Avatar name={log.member_name ?? "?"} src={log.member_photo} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{log.member_name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {log.event_name} · {log.church_name}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={log.is_counted ? "success" : "warning"}>
                    {log.is_counted ? "Counted" : "Dup"}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">{timeAgo(log.scanned_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SurfaceContent>
    </Surface>
  );
}

function CampusTable({ campuses }: { campuses: Awaited<ReturnType<typeof getCampusBreakdown>> }) {
  return (
    <Surface>
      <SurfaceHeader>
        <SurfaceTitle>Campus Overview</SurfaceTitle>
      </SurfaceHeader>
      <SurfaceContent className="px-2 py-2">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2 font-medium">Campus</th>
                <th className="px-3 py-2 font-medium">Location</th>
                <th className="px-3 py-2 text-right font-medium">Members</th>
                <th className="px-3 py-2 text-right font-medium">Today</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {campuses.map((c) => (
                <tr key={c.church_id} className="hover:bg-muted/50">
                  <td className="px-3 py-2.5 font-medium">{c.church_name}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {c.city_name}, {c.country_name}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c.member_count}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {c.attendance_today > 0 ? <span className="font-semibold text-success">{c.attendance_today}</span> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceContent>
    </Surface>
  );
}

function EmptyState({ icon: Icon, title, desc }: { icon: IconType; title: string; desc: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="mt-3 text-sm font-medium">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-muted-foreground">{desc}</p>
    </div>
  );
}
