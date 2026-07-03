import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser-side auth client (anon key, no server imports).
 *
 * Safe to import from Client Components — this file pulls in NO server-only
 * modules (next/headers). Used to drive Google OAuth + Phone OTP from the
 * browser.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export function authBrowser() {
  return createBrowserClient(url, anonKey);
}
