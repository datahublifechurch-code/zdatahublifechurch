import { redirect } from "next/navigation";
import Link from "next/link";
import { UserPlus, Clock, CheckCircle2, XCircle, GitMerge } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { listRegistrations, countPending } from "@/lib/db/registrations-repo";
import { PageHeader } from "@/components/page-header";
import { Surface } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { RegistrationReview } from "@/components/registration/registration-review";
import { formatDate, type IconType } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RegistrationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!can(user.role_key, "members:manage")) redirect("/dashboard");

  const [pending, recent] = await Promise.all([
    listRegistrations("pending"),
    Promise.resolve(listRegistrations()),
  ]);
  const reviewed = recent.filter(
    (r) => r.status === "approved" || r.status === "rejected" || r.status === "merged",
  ).slice(0, 10);
  const pendingCount = countPending();

  return (
    <>
      <PageHeader
        title="Registrations"
        description={`${pendingCount} pending ${pendingCount === 1 ? "review" : "reviews"} awaiting approval`}
      />

      {/* Summary tiles */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryTile icon={Clock} tone="warning" label="Pending" value={pendingCount} />
        <SummaryTile icon={UserPlus} tone="primary" label="Total Submitted" value={recent.length} />
        <SummaryTile icon={CheckCircle2} tone="success" label="Approved" value={reviewed.filter((r) => r.status === "approved").length} />
        <SummaryTile icon={GitMerge} tone="default" label="Merged / Rejected" value={reviewed.filter((r) => r.status !== "approved").length} />
      </div>

      {/* Pending list */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Awaiting Review
        </h2>
        {pending.length === 0 ? (
          <Surface className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft">
              <CheckCircle2 className="h-7 w-7 text-success" />
            </div>
            <p className="mt-4 text-base font-semibold">All caught up!</p>
            <p className="mt-1 text-sm text-muted-foreground">
              No registrations are waiting for review right now.
            </p>
          </Surface>
        ) : (
          <div className="space-y-3">
            {pending.map((reg) => (
              <RegistrationReview key={reg.id} registration={reg} />
            ))}
          </div>
        )}
      </section>

      {/* Recently reviewed */}
      {reviewed.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Recently Reviewed
          </h2>
          <Surface className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40">
                  <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 font-medium">Decision</th>
                    <th className="px-4 py-3 font-medium">By</th>
                    <th className="px-4 py-3 font-medium">Member</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {reviewed.map((reg) => (
                    <tr key={reg.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{reg.full_name}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(reg.submitted_at)}</td>
                      <td className="px-4 py-3">
                        <DecisionBadge status={reg.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{reg.reviewer_name ?? "—"}</td>
                      <td className="px-4 py-3">
                        {reg.created_member_id ? (
                          <Link href={`/members/${reg.created_member_id}`} className="text-xs font-medium text-primary hover:underline">
                            View profile →
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </section>
      )}
    </>
  );
}

function SummaryTile({ icon: Icon, tone, label, value }: { icon: IconType; tone: string; label: string; value: number }) {
  const tones: Record<string, string> = {
    primary: "bg-accent text-primary",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    default: "bg-muted text-muted-foreground",
  };
  return (
    <Surface className="flex items-center gap-3 p-4">
      <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className="text-2xl font-bold leading-none">{value}</div>
        <div className="mt-1 text-xs text-muted-foreground">{label}</div>
      </div>
    </Surface>
  );
}

function DecisionBadge({ status }: { status: string }) {
  if (status === "approved") return <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Approved</Badge>;
  if (status === "rejected") return <Badge variant="danger"><XCircle className="h-3 w-3" /> Rejected</Badge>;
  if (status === "merged") return <Badge variant="default"><GitMerge className="h-3 w-3" /> Merged</Badge>;
  return <Badge variant="muted">{status}</Badge>;
}
