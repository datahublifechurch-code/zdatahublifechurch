import { redirect } from "next/navigation";
import { Database, Server, Shield, Boxes, HardDrive, KeyRound } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { getRoles, listUsers, getGlobalStats } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/lib/auth/rbac";
import { type IconType } from "@/lib/utils";
import type { RoleKey } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!can(user.role_key, "users:manage")) redirect("/dashboard");

  const [roles, users, stats] = await Promise.all([
    getRoles(),
    listUsers(),
    getGlobalStats(),
  ]);

  return (
    <>
      <PageHeader title="Settings" description="System configuration, roles, and platform information." />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* System info */}
        <Surface>
          <SurfaceHeader><SurfaceTitle>System</SurfaceTitle></SurfaceHeader>
          <SurfaceContent className="space-y-3">
            <InfoRow icon={Database} label="Database" value="SQLite (local) — Postgres-compatible" />
            <InfoRow icon={Server} label="Backend" value="Supabase-ready repository layer" />
            <InfoRow icon={Boxes} label="Members" value={stats.total_members.toLocaleString()} />
            <InfoRow icon={Boxes} label="Campuses" value={stats.total_churches.toString()} />
            <InfoRow icon={HardDrive} label="Photos / QR" value="Served from /static (local CDN)" />
            <InfoRow icon={Shield} label="Auth" value="Email + password (Supabase Auth ready)" />
          </SurfaceContent>
        </Surface>

        {/* Users & roles */}
        <Surface>
          <SurfaceHeader>
            <SurfaceTitle>Users</SurfaceTitle>
            <Badge variant="muted">{users.length}</Badge>
          </SurfaceHeader>
          <SurfaceContent className="px-2 py-2">
            <ul className="divide-y divide-border">
              {users.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-primary">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{u.full_name}</div>
                    <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                  </div>
                  <Badge variant="outline">{ROLE_LABELS[u.role_key as RoleKey]}</Badge>
                </li>
              ))}
            </ul>
          </SurfaceContent>
        </Surface>
      </div>

      {/* Roles reference */}
      <Surface className="mt-4">
        <SurfaceHeader><SurfaceTitle>Role-Based Access Control</SurfaceTitle></SurfaceHeader>
        <SurfaceContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Rank</th>
                  <th className="py-2 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 font-medium">{r.name}</td>
                    <td className="py-2.5 pr-4"><Badge variant="muted">{r.rank}</Badge></td>
                    <td className="py-2.5 text-muted-foreground">{r.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceContent>
      </Surface>
    </>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: IconType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="text-sm">{value}</div>
      </div>
    </div>
  );
}
