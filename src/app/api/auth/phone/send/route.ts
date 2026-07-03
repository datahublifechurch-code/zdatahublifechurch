import { NextResponse } from "next/server";
import { authBrowser } from "@/lib/supabase/auth-browser";
import { getUserByPhone } from "@/lib/data";

export const runtime = "nodejs";

interface Body {
  phone?: string;
}

/**
 * Send an SMS OTP code to a phone number.
 *
 * Pre-check: we verify the phone matches an existing app user BEFORE sending
 * the SMS, so (a) we never text random numbers, and (b) we don't waste SMS
 * credits on unrecognised numbers. The actual code is sent by Supabase Auth
 * via your configured SMS provider.
 */
export async function POST(req: Request) {
  const { phone } = (await req.json().catch(() => ({}))) as Body;
  if (!phone || phone.replace(/[^\d]/g, "").length < 9) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }

  // Normalize to E.164 for Supabase (assume PH +63 if no country code).
  const digits = phone.replace(/[^\d]/g, "");
  const e164 = phone.startsWith("+") ? phone : digits.startsWith("0") ? `+63${digits.slice(1)}` : `+${digits}`;

  // Security: only send to recognized numbers.
  const user = await getUserByPhone(e164);
  if (!user) {
    return NextResponse.json({ error: "This phone number isn't linked to an account. Ask an admin to add it." }, { status: 404 });
  }

  const supabase = authBrowser();
  const { error } = await supabase.auth.signInWithOtp({ phone: e164 });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, sent_to: e164 });
}
