import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Calendar,
  CalendarCheck,
  Users as UsersIcon,
  Church as ChurchIcon,
  Heart,
  Briefcase,
  GraduationCap,
  Droplet,
  Network as NetworkIcon,
  ChevronRight,
  Frown,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewMember } from "@/lib/auth/rbac";
import { getMemberById, getMemberAttendance, getMemberMinistries } from "@/lib/data";
import { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent } from "@/components/ui/surface";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { statusTone } from "@/components/members/member-grid";
import { formatDate, formatTime, type IconType } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!canViewMember(user.role_key)) redirect("/dashboard");

  const { id } = await params;
  const member = await getMemberById(id);
  if (!member) notFound();

  const [attendance, ministries] = await Promise.all([
    getMemberAttendance(id, 50),
    getMemberMinistries(id),
  ]);

  const age = member.age ?? null;

  const counted = attendance.filter((a) => a.is_counted).length;
  const lastVisit = attendance.find((a) => a.is_counted);

  return (
    <>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href="/members">
            <ArrowLeft className="h-4 w-4" /> Members
          </Link>
        </Button>
      </div>

      {/* Header card */}
      <Surface className="overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-primary/80 to-primary/40" />
        <div className="px-6 pb-6">
          <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end">
            <Avatar
              name={member.full_name}
              src={member.photo_url}
              size="2xl"
              className="border-4 border-card shadow-md"
            />
            <div className="flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">{member.full_name}</h1>
                <Badge variant={statusTone(member.membership_status)}>
                  {member.membership_status ?? "Unknown"}
                </Badge>
              </div>
              {member.member_code && (
                <p className="mt-0.5 text-sm font-medium text-muted-foreground">
                  Member ID · {member.member_code}
                </p>
              )}
            </div>
          </div>
        </div>
      </Surface>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* Left column: details */}
        <div className="space-y-4 lg:col-span-2">
          {/* Attendance summary */}
          <div className="grid grid-cols-3 gap-3">
            <MiniStat label="Visits Logged" value={attendance.length} />
            <MiniStat label="Days Attended" value={counted} tone="success" />
            <MiniStat label="Last Visit" value={lastVisit ? formatDate(lastVisit.scan_date, { month: "short", day: "numeric" }) : "—"} tone="primary" />
          </div>

          {/* Contact & info */}
          <Surface>
            <SurfaceHeader>
              <SurfaceTitle>Profile Details</SurfaceTitle>
            </SurfaceHeader>
            <SurfaceContent className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Detail icon={Mail} label="Email" value={member.email} />
              <Detail icon={Phone} label="Mobile" value={member.contact_number} />
              <Detail icon={Calendar} label="Birthday" value={member.date_of_birth ? `${formatDate(member.date_of_birth)}${age != null ? ` (${age})` : ""}` : null} />
              <Detail icon={Heart} label="Marital Status" value={member.marital_status} />
              <Detail icon={Briefcase} label="Occupation" value={member.occupation_status} />
              <Detail icon={GraduationCap} label="School" value={member.school_name} />
              <Detail icon={Droplet} label="Blood Type" value={member.blood_type} />
              <Detail icon={MapPin} label="Home Address" value={[member.house_street, member.barangay, member.city].filter(Boolean).join(", ") || null} />
            </SurfaceContent>
          </Surface>

          {/* Attendance timeline */}
          <Surface>
            <SurfaceHeader>
              <SurfaceTitle>Attendance History</SurfaceTitle>
              <Badge variant="muted">{attendance.length} scans</Badge>
            </SurfaceHeader>
            <SurfaceContent className="px-2 py-2">
              {attendance.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Frown className="h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">No attendance recorded yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Check-ins will appear here once this member attends a service.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {attendance.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-3 py-3">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${a.is_counted ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
                        <CalendarCheck className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium">{a.event_name}</div>
                        <div className="text-xs text-muted-foreground">{formatDate(a.scan_date)} · {formatTime(a.scanned_at)}</div>
                      </div>
                      <Badge variant={a.is_counted ? "success" : "warning"}>
                        {a.is_counted ? "Counted" : "Duplicate"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceContent>
          </Surface>
        </div>

        {/* Right column: church, QR, ministries */}
        <div className="space-y-4">
          {/* QR card */}
          {member.qr_url && (
            <Surface className="p-5 text-center">
              <SurfaceTitle className="text-center">Member QR Code</SurfaceTitle>
              <p className="mt-1 text-xs text-muted-foreground">Scan at any gate to check in.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={member.qr_url}
                alt={`${member.full_name} QR code`}
                className="mx-auto mt-4 h-44 w-44 rounded-xl border border-border bg-white p-2"
              />
            </Surface>
          )}

          {/* Church & leadership */}
          <Surface>
            <SurfaceHeader>
              <SurfaceTitle>Church & Leadership</SurfaceTitle>
            </SurfaceHeader>
            <SurfaceContent className="space-y-3">
              {member.church_name && (
                <Link href={`/campuses`} className="flex items-center gap-3 rounded-lg p-2 -mx-2 hover:bg-muted">
                  <ChurchIcon className="h-4 w-4 text-primary" />
                  <span className="text-sm font-medium">{member.church_name}</span>
                  <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                </Link>
              )}
              <Detail icon={NetworkIcon} label="Network" value={member.network} />
              <Detail icon={UsersIcon} label="Network Leader" value={member.network_leader_name} />
              <Detail icon={UsersIcon} label="LifeGroup Leader" value={member.lifegroup_leader} />
            </SurfaceContent>
          </Surface>

          {/* Ministries */}
          {ministries.length > 0 && (
            <Surface>
              <SurfaceHeader>
                <SurfaceTitle>Ministries</SurfaceTitle>
                <Badge variant="muted">{ministries.length}</Badge>
              </SurfaceHeader>
              <SurfaceContent className="flex flex-wrap gap-2">
                {ministries.map((m) => (
                  <Badge key={m.id} variant="default">{m.name}</Badge>
                ))}
              </SurfaceContent>
            </Surface>
          )}
        </div>
      </div>
    </>
  );
}

function MiniStat({ label, value, tone = "neutral" }: { label: string; value: string | number; tone?: "neutral" | "success" | "primary" }) {
  const tones = {
    neutral: "text-foreground",
    success: "text-success",
    primary: "text-primary",
  };
  return (
    <Surface className="p-4 text-center">
      <div className={`text-2xl font-bold ${tones[tone]}`}>{value}</div>
      <div className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
    </Surface>
  );
}

function Detail({ icon: Icon, label, value }: { icon: IconType; label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="text-sm text-foreground">{value || <span className="text-muted-foreground">—</span>}</div>
      </div>
    </div>
  );
}
