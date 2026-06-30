import Link from "next/link";
import { Mail, MapPin, QrCode as QrIcon } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Surface } from "@/components/ui/surface";
import { Badge, badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";
import type { Member, MembershipStatus } from "@/lib/types";

/** Map a membership status string to a badge tone. */
function statusTone(status: string | null): VariantProps<typeof badgeVariants>["variant"] {
  if (!status) return "muted";
  const s = status.toLowerCase();
  if (s.includes("active")) return "success";
  if (s.includes("volunteer") || s.includes("worker")) return "default";
  if (s.includes("inactive")) return "warning";
  return "muted";
}

export function MemberGrid({ members }: { members: Member[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {members.map((m) => (
        <MemberCard key={m.id} member={m} />
      ))}
    </div>
  );
}

function MemberCard({ member }: { member: Member }) {
  const age = member.age ?? null;

  return (
    <Link href={`/members/${member.id}`} className="block focus-visible:outline-none">
      <Surface className="h-full p-4 transition-all hover:-translate-y-0.5 hover:shadow-md">
        <div className="flex items-start gap-3">
          <Avatar name={member.full_name} src={member.photo_url} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="truncate font-semibold leading-tight">{member.full_name}</h3>
              {member.qr_url && <QrIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            </div>
            {member.member_code && (
              <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {member.member_code}
              </p>
            )}
            <Badge variant={statusTone(member.membership_status)} className="mt-2">
              {member.membership_status ?? "Unknown"}
            </Badge>
          </div>
        </div>

        <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
          {member.church_name && (
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{member.church_name}</span>
            </div>
          )}
          {member.email && (
            <div className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{member.email}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
            {member.network && <span>· {member.network}</span>}
            {age != null && <span>· {age} yrs</span>}
            {member.network_leader_name && (
              <span className="block truncate">· Leader: {member.network_leader_name}</span>
            )}
          </div>
        </div>
      </Surface>
    </Link>
  );
}

export { statusTone };
export type { MembershipStatus };
