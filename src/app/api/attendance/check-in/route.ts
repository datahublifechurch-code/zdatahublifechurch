import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import {
  getMemberByCode,
  getServices,
  ensureEvent,
  recordCheckin,
  writeAudit,
  getMemberById,
} from "@/lib/data";

export const runtime = "nodejs";

interface Body {
  payload?: string;      // QR payload or member code
  memberId?: string;     // for manual lookup
  eventId?: string;
  churchId?: string;
  serviceId?: string;
  eventName?: string;
  method?: "qr" | "manual" | "override";
}

/**
 * Record a check-in. Enforces the one-attendance-per-day rule (see
 * recordCheckin). Returns a status the UI colors green/yellow/red.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user.role_key, "attendance:checkin")) {
    return NextResponse.json({ error: "Forbidden — no check-in permission" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Body;
  // Resolve the church: the gate keeper's assigned church, unless a global
  // admin explicitly picks one.
  const churchId = can(user.role_key, "members:view_global") && body.churchId
    ? body.churchId
    : user.church_id;
  if (!churchId) {
    return NextResponse.json({ error: "No campus assigned to this account." }, { status: 400 });
  }

  // Find the member by QR payload/code or explicit id (manual lookup).
  let member: Awaited<ReturnType<typeof getMemberByCode>> = undefined;
  if (body.payload) {
    member = await getMemberByCode(body.payload.trim());
  }
  if (!member && body.memberId) {
    member = await getMemberById(body.memberId);
  }
  if (!member) {
    return NextResponse.json({ status: "invalid", message: "Member not found for this QR." });
  }

  // Resolve the event: explicit event > service-today > default "Service".
  let eventId = body.eventId;
  if (!eventId) {
    const today = new Date().getDay();
    const services = await getServices(churchId);
    // Prefer a service that matches today's day-of-week if the client named one.
    const matched =
      services.find((s) => body.serviceId && s.id === body.serviceId) ??
      services.find((s) => body.eventName && s.name.includes(body.eventName)) ??
      services.find((s) => s.day_of_week === today) ??
      services[0];
    const evt = await ensureEvent({
      churchId,
      serviceId: matched?.id ?? null,
      name: matched?.name ?? body.eventName ?? "Service",
      date: new Date().toISOString().slice(0, 10),
      startTime: matched?.start_time ?? null,
      category: matched?.category ?? null,
    });
    eventId = evt.id;
  }

  const result = await recordCheckin({
    member,
    eventId,
    churchId,
    method: body.method ?? "qr",
    scannedBy: user.id,
  });

  await writeAudit({
    actorUserId: user.id,
    actorName: user.full_name,
    action: "attendance.checkin",
    entity: "members",
    entityId: member.id,
    detail: `${result.status} · ${member.full_name} (${member.member_code ?? "no-code"})`,
  });

  return NextResponse.json({
    status: result.status,
    member: {
      id: member.id,
      full_name: member.full_name,
      member_code: member.member_code,
      photo_url: member.photo_url,
      church_name: member.church_name ?? null,
      network_leader_name: member.network_leader_name ?? null,
    },
    scanned_at: result.log.scanned_at,
    scan_date: result.log.scan_date,
    message:
      result.status === "accepted"
        ? "Welcome! Check-in recorded."
        : result.status === "already_counted"
          ? "Already checked in today — logged for audit."
          : "Invalid.",
  });
}
