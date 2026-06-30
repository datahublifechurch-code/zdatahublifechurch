import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { getRecentAttendance } from "@/lib/data";

export const runtime = "nodejs";

/** Live recent check-ins for the Gate Keeper side panel. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user.role_key, "attendance:checkin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const limit = Math.min(Number(searchParams.get("limit") ?? 15), 50);
  // Scope to the gate keeper's church unless they're global.
  const churchId = can(user.role_key, "members:view_global")
    ? searchParams.get("church_id") ?? undefined
    : user.church_id ?? undefined;

  const logs = await getRecentAttendance({ churchId, limit });
  return NextResponse.json({ logs });
}
