import { NextResponse } from "next/server";
import { authBrowser } from "@/lib/supabase/auth-browser";
import { bridgeByPhone } from "@/lib/auth/bridge";

export const runtime = "nodejs";

interface Body {
  phone?: string;
  token?: string;
}

/**
 * Verify an SMS OTP code and bridge to the app session.
 *
 * Supabase Auth verifies the code; on success it establishes a Supabase session.
 * We then read the phone from that session and bridge it to OUR app session
 * (matching the phone to an existing user).
 */
export async function POST(req: Request) {
  const { phone, token } = (await req.json().catch(() => ({}))) as Body;
  if (!phone || !token) {
    return NextResponse.json({ error: "Phone and code are required." }, { status: 400 });
  }

  const digits = phone.replace(/[^\d]/g, "");
  const e164 = phone.startsWith("+") ? phone : digits.startsWith("0") ? `+63${digits.slice(1)}` : `+${digits}`;

  const supabase = authBrowser();
  const { error } = await supabase.auth.verifyOtp({ phone: e164, token, type: "sms" });
  if (error) {
    return NextResponse.json({ error: "Invalid or expired code." }, { status: 401 });
  }

  const result = await bridgeByPhone(e164);
  if (!result.ok) {
    await supabase.auth.signOut();
    const reason = result.reason === "inactive" ? "This account is inactive." : "No account linked to this phone.";
    return NextResponse.json({ error: reason }, { status: 403 });
  }

  return NextResponse.json({ ok: true, user: result.user });
}
