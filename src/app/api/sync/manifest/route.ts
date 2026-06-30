import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { getRosterManifest, issueSyncToken } from "@/lib/db/sync-repo";

export const runtime = "nodejs";

/**
 * Sync manifest. Returns the roster version for the gate keeper's church plus
 * a short-lived sync token the client uses to derive its AES-GCM encryption key.
 *
 * The client compares `version` to its cached version to decide whether to
 * re-download the full roster.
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

  const manifest = await getRosterManifest(churchId);
  const syncToken = issueSyncToken(user.id, churchId);

  return NextResponse.json({
    church_id: churchId,
    version: manifest.version,
    member_count: manifest.memberCount,
    generated_at: manifest.generatedAt,
    sync_token: syncToken,
  });
}
