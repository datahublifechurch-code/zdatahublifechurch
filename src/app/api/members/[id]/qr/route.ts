import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewMember } from "@/lib/auth/rbac";
import { getMemberById } from "@/lib/data";

export const runtime = "nodejs";

/**
 * Generate a QR PNG for a member on demand. The payload is the member's
 * qr_payload (resolved at check-in). Used for newly approved registrations and
 * as a print/download source for any member.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canViewMember(user.role_key)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const member = await getMemberById(id);
  if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const payload = member.qr_payload ?? member.member_code ?? member.id;
  const png = await QRCode.toBuffer(payload, {
    width: 512,
    margin: 2,
    color: { dark: "#14151a", light: "#ffffff" },
    errorCorrectionLevel: "M",
  });

  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
