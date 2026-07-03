import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

/**
 * Server-side auth client bound to request cookies. SERVER-ONLY.
 *
 * Used by route handlers (the OAuth callback) to exchange the OAuth code for a
 * Supabase session and read the authenticated identity. Never import this from
 * a Client Component (it depends on next/headers).
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export async function authServer() {
  const store = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(toSet) {
        try {
          toSet.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component where cookies can't be set — safe to
          // ignore; the middleware refresh path handles it.
        }
      },
    },
  });
}
