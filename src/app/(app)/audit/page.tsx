import { redirect } from "next/navigation";
import { ShieldCheck, User as UserIcon } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getAuditLogs } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const logs = await getAuditLogs(100);

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="A tamper-evident record of significant actions across the platform."
      />
      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    <ShieldCheck className="mx-auto mb-2 h-8 w-8 opacity-50" />
                    No activity recorded yet. Actions like check-ins will appear here.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/30">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      <div>{formatDate(log.created_at, { month: "short", day: "numeric", year: "numeric" })}</div>
                      <div>{formatTime(log.created_at)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2 text-xs">
                        <UserIcon className="h-3 w-3 text-muted-foreground" />
                        {log.actor_name ?? "System"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="font-mono text-[11px]">{log.action}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{log.detail ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Surface>
    </>
  );
}
