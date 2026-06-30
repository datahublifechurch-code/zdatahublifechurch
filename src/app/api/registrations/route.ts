import { NextResponse } from "next/server";
import { submitRegistration } from "@/lib/db/registrations-repo";

export const runtime = "nodejs";

/**
 * Public self-registration. No auth — anyone can submit. Duplicate detection
 * runs automatically; the result is stored for admin review but NOT exposed in
 * detail to the submitter (we just confirm receipt) to avoid leaking whether a
 * matching member exists.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    first_name?: string;
    last_name?: string;
    email?: string;
    mobile?: string;
    birthday?: string;
    barangay?: string;
    city?: string;
    country?: string;
    church_id?: string;
    church_name_text?: string;
    network_leader_id?: string;
    network_leader_name?: string;
  };

  // Validate required fields.
  if (!body.first_name?.trim() || !body.last_name?.trim()) {
    return NextResponse.json({ error: "First and last name are required." }, { status: 400 });
  }
  if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  try {
    const result = submitRegistration({
      first_name: body.first_name.trim(),
      last_name: body.last_name.trim(),
      email: body.email?.trim() || undefined,
      mobile: body.mobile?.trim() || undefined,
      birthday: body.birthday || undefined,
      barangay: body.barangay?.trim() || undefined,
      city: body.city?.trim() || undefined,
      country: body.country?.trim() || undefined,
      church_id: body.church_id || null,
      church_name_text: body.church_name_text || undefined,
      network_leader_id: body.network_leader_id || null,
      network_leader_name: body.network_leader_name || undefined,
    });

    // Don't leak duplicate details; just confirm submission.
    return NextResponse.json({
      id: result.id,
      received: true,
      message:
        result.duplicate.best_match
          ? "Thank you! Your registration was received and is under review."
          : "Thank you! Your registration was received and is pending approval.",
    });
  } catch {
    return NextResponse.json({ error: "Could not submit registration. Please try again." }, { status: 500 });
  }
}
