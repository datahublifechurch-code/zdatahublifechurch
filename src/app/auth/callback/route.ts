import { NextResponse } from "next/server";
import { authServer } from "@/lib/supabase/auth-server";
import { bridgeByEmail } from "@/lib/auth/bridge";

export const runtime = "nodejs";

/**
 * Google OAuth callback.
 *
 * After the user picks their Google account, Supabase redirects here with a
 * `code`. We exchange it for a Supabase session, read the verified email, and
 * bridge it to our app session (if the email matches an existing user).
 *
 * Auth config (set in Supabase Dashboard → Authentication → URL Configuration):
 *   Site URL:          https://zdatahublifechurch.vercel.app
 *   Redirect URL:      https://zdatahublifechurch.vercel.app/auth/callback
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const origin = url.origin;

  if (!code) {
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_no_code`);
  }

  const supabase = await authServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_failed`);
  }

  // Read the authenticated user's email.
  const { data: authData } = await supabase.auth.getUser();
  const email = authData.user?.email;
  if (!email) {
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_no_email`);
  }

  const result = await bridgeByEmail(email);
  if (!result.ok) {
    // No matching user — sign them out of Supabase and show a clear message.
    await supabase.auth.signOut();
    const reason = result.reason === "inactive" ? "account_inactive" : "no_account";
    return NextResponse.redirect(`${origin}/sign-in?error=${reason}`);
  }

  return NextResponse.redirect(`${origin}/dashboard`);
}
