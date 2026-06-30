import { redirect } from "next/navigation";
import { CalendarDays, Clock, Church as ChurchIcon, Tag } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { getServices, getChurches, getEvents, getRecentAttendance } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { timeAgo } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function EventsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  // Scope: church admins see their campus; global admins see a picker view of all.
  const isGlobal = can(user.role_key, "members:view_global");
  const scopedChurchId = !isGlobal && user.church_id ? user.church_id : null;
  const churches = await getChurches();
  const focusChurchId = scopedChurchId ?? churches[0]?.id;
  const focusChurch = churches.find((c) => c.id === focusChurchId);

  const [services, events, recent] = await Promise.all([
    getServices(focusChurchId),
    getEvents(focusChurchId, 10),
    getRecentAttendance({ churchId: focusChurchId, limit: 8 }),
  ]);

  return (
    <>
      <PageHeader
        title="Events & Services"
        description={focusChurch ? `Schedule and recent activity at ${focusChurch.name}` : "Service schedules"}
      />

      {scopedChurchId && (
        <div className="mb-4 rounded-lg border border-border bg-accent/50 px-4 py-2.5 text-sm text-muted-foreground">
          Showing your campus. {isGlobal ? "Use the campuses page to switch." : ""}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Services schedule */}
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Weekly Schedule</SurfaceTitle>
            <Badge variant="muted">{services.length} services</Badge>
          </SurfaceHeader>
          <SurfaceContent className="px-2 py-2">
            {services.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No services configured.</p>
            ) : (
              <ul className="divide-y divide-border">
                {services.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-3 py-3">
                    <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-accent text-primary">
                      <CalendarDays className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{s.name}</div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        {s.day_of_week != null && <span>{DAYS[s.day_of_week]}</span>}
                        {s.start_time && (
                          <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {s.start_time}</span>
                        )}
                        {s.category && (
                          <span className="flex items-center gap-1"><Tag className="h-3 w-3" /> {s.category}</span>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceContent>
        </Surface>

        {/* Recent events */}
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Recent Events</SurfaceTitle>
            <Badge variant="muted">{events.length}</Badge>
          </SurfaceHeader>
          <SurfaceContent className="px-2 py-2">
            {events.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No events yet. Events are created automatically as members check in.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {events.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-3 py-3">
                    <ChurchIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{e.name}</div>
                      <div className="text-xs text-muted-foreground">{e.event_date}{e.start_time ? ` · ${e.start_time}` : ""}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceContent>
        </Surface>
      </div>

      {/* Recent attendance */}
      <Surface className="mt-4">
        <SurfaceHeader>
          <SurfaceTitle>Latest Check-ins</SurfaceTitle>
        </SurfaceHeader>
        <SurfaceContent className="px-2 py-2">
          {recent.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No check-ins yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((log) => (
                <li key={log.id} className="flex items-center gap-3 px-3 py-2.5">
                  <Avatar name={log.member_name ?? "?"} src={log.member_photo} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{log.member_name}</div>
                    <div className="truncate text-xs text-muted-foreground">{log.event_name}</div>
                  </div>
                  <Badge variant={log.is_counted ? "success" : "warning"}>{log.is_counted ? "In" : "Dup"}</Badge>
                  <span className="text-xs text-muted-foreground">{timeAgo(log.scanned_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SurfaceContent>
      </Surface>
    </>
  );
}
