import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { applyOutbox } from "@/lib/db/sync-repo";

export const runtime = "nodejs";

interface ClientCheckin {
  client_id: string;     // idempotency key generated on the client
  member_id: string;
  payload: string;       // the QR payload scanned
  event_name?: string;
  scanned_at: string;    // ISO timestamp captured offline
  scan_date: string;     // local date string (yyyy-mm-dd)
  method: "qr" | "manual" | "override";
}

interface Body {
  church_id?: string;
  checkins: ClientCheckin[];
}

/**
 * Push a batch of check-ins captured offline. Each is applied with the
 * one-attendance-per-day rule and de-duplicated by `client_id`, so re-uploads
 * (e.g. after a flaky connection) never create duplicate records.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user.role_key, "attendance:checkin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const churchId = can(user.role_key, "members:view_global")
    ? user.church_id ?? null
    : user.church_id;
  if (!churchId) {
    return NextResponse.json({ error: "No campus assigned." }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as Body;
  if (!Array.isArray(body.checkins) || body.checkins.length === 0) {
    return NextResponse.json({ applied: 0, results: [] });
  }

  const results = await applyOutbox({
    churchId,
    scannedBy: user.id,
    checkins: body.checkins,
  });

  return NextResponse.json({
    applied: results.filter((r) => r.applied).length,
    results,
  });
}
