import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import {
  approveRegistration,
  rejectRegistration,
  mergeRegistration,
} from "@/lib/db/registrations-repo";

export const runtime = "nodejs";

interface Body {
  action: "approve" | "reject" | "merge";
  registration_id: string;
  notes?: string;
  into_member_id?: string; // for merge
}

/** Apply a review decision to a registration. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user.role_key, "members:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Body;
  if (!body.registration_id || !body.action) {
    return NextResponse.json({ error: "Missing registration_id or action." }, { status: 400 });
  }

  if (body.action === "approve") {
    const result = approveRegistration({
      registrationId: body.registration_id,
      reviewedBy: user.id,
      reviewerName: user.full_name,
      notes: body.notes,
    });
    if (!result) return NextResponse.json({ error: "Registration not found." }, { status: 404 });
    return NextResponse.json({ ok: true, ...result });
  }

  if (body.action === "reject") {
    rejectRegistration({
      registrationId: body.registration_id,
      reviewedBy: user.id,
      reviewerName: user.full_name,
      notes: body.notes,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "merge") {
    if (!body.into_member_id) {
      return NextResponse.json({ error: "into_member_id is required for merge." }, { status: 400 });
    }
    mergeRegistration({
      registrationId: body.registration_id,
      intoMemberId: body.into_member_id,
      reviewedBy: user.id,
      reviewerName: user.full_name,
      notes: body.notes,
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
