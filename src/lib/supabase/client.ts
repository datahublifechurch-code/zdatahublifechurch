import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase client module.
 *
 * Two clients:
 *  - `supabasePublic`: anon key, used client-side (subject to RLS).
 *  - `supabaseAdmin`: service_role key, bypasses RLS — SERVER-SIDE ONLY.
 *    Used by API routes, server components, and the import script.
 *
 * The service-role client is the "trust boundary": all privileged writes go
 * through it on the server, so RLS protects against unauthenticated/anonymous
 * access while the app can still perform its operations.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** True when Supabase env vars are configured (vs. falling back to local SQLite). */
export const USE_SUPABASE = process.env.USE_SUPABASE === "true" && !!url && !!anonKey;

let publicClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

/** Anonymous-scoped client (RLS applies). Safe to expose to the browser. */
export function getSupabasePublic(): SupabaseClient {
  if (!publicClient) {
    if (!url || !anonKey) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY");
    publicClient = createClient(url, anonKey, { auth: { persistSession: false } });
  }
  return publicClient;
}

/** Admin client (service_role, bypasses RLS). SERVER-SIDE ONLY. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!adminClient) {
    if (!url || !serviceKey) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

export { url as SUPABASE_URL };
