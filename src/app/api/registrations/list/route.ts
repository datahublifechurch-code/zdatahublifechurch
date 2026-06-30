import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { listRegistrations, countPending } from "@/lib/db/registrations-repo";

export const runtime = "nodejs";

/** List registrations (admin only). Optional status filter via query. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user.role_key, "members:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const status = (searchParams.get("status") ?? undefined) as
    | "pending"
    | "approved"
    | "rejected"
    | "merged"
    | undefined;

  const [registrations, pending] = [listRegistrations(status), countPending()];
  return NextResponse.json({ registrations, pending });
}
