import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { getRoster } from "@/lib/db/sync-repo";

export const runtime = "nodejs";

/**
 * Full roster download. The client pulls this when its cached version is stale.
 * Returns the minimal fields the Gate Keeper needs to resolve scans offline:
 * member id, name, photo URL, QR payload, member code, and the daily-dedupe key.
 *
 * Photos are referenced by URL only — the client caches the small set of images
 * it has actually displayed (progressive enhancement, not required for scanning).
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user.role_key, "attendance:checkin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const churchId = user.church_id;
  if (!churchId) {
    return NextResponse.json({ error: "No campus assigned." }, { status: 400 });
  }

  const roster = await getRoster(churchId);
  return NextResponse.json({ roster });
}
