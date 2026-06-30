import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can, canViewMember } from "@/lib/auth/rbac";
import { listMembers, countMembers } from "@/lib/data";

export const runtime = "nodejs";

/**
 * Member search endpoint — powers the directory and the Gate Keeper's manual
 * lookup. Scoped by role: global viewers see all, church admins see their
 * church, network leaders see their disciples. Designed to return <100ms.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canViewMember(user.role_key)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const churchId = searchParams.get("church_id") ?? undefined;
  const leaderId = searchParams.get("leader_id") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  const limit = Math.min(Number(searchParams.get("limit") ?? 30), 100);
  const offset = Number(searchParams.get("offset") ?? 0);

  // Apply role scoping on top of any client filters.
  const scope: { church_id?: string; network_leader_id?: string } = {};
  if (can(user.role_key, "members:view_global")) {
    // Global viewers: no hard scope, but respect explicit church filter.
  } else if (can(user.role_key, "members:view_church") && user.church_id) {
    scope.church_id = user.church_id;
  } else if (can(user.role_key, "members:view_network") && user.member_id) {
    // Network leaders: scoped to members they disciple (by leader link).
    scope.network_leader_id = user.member_id;
  }

  const query = {
    search: q || undefined,
    church_id: scope.church_id ?? churchId,
    network_leader_id: scope.network_leader_id ?? leaderId,
    membership_status: status,
    limit,
    offset,
  };

  const [members, total] = await Promise.all([listMembers(query), countMembers(query)]);
  return NextResponse.json({ members, total, limit, offset });
}
