import { getUserByEmail, getUserByPhone } from "@/lib/data";
import { createSession } from "@/lib/auth/session";
import type { RoleKey } from "@/lib/types";

/**
 * OAuth/OTP → app session bridge.
 *
 * Supabase Auth manages the OAuth/OTP flow and its own session. But our app
 * authorizes against the `users` table (with roles + church scoping). This
 * helper takes a Supabase-authenticated identity (email or phone) and, if it
 * matches an existing app user, issues OUR app session cookie.
 *
 * Security model:
 *  - Only identities matching an EXISTING user get in. A random Google account
 *    or phone number with no matching user is rejected.
 *  - Email/password login continues to work unchanged alongside this.
 */

export interface BridgeResult {
  ok: boolean;
  user?: { id: string; email: string; full_name: string; role_key: RoleKey; role_name: string };
  reason?: "no_match" | "inactive";
}

export async function bridgeByEmail(email: string): Promise<BridgeResult> {
  const user = await getUserByEmail(email);
  return finalize(user);
}

export async function bridgeByPhone(phone: string): Promise<BridgeResult> {
  const user = await getUserByPhone(phone);
  return finalize(user);
}

async function finalize(
  user:
    | {
        id: string;
        email: string;
        full_name: string;
        is_active: boolean;
        role_key: RoleKey;
        role_name: string;
      }
    | undefined,
): Promise<BridgeResult> {
  if (!user) return { ok: false, reason: "no_match" };
  if (!user.is_active) return { ok: false, reason: "inactive" };
  await createSession(user.id, user.role_key);
  return {
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role_key: user.role_key,
      role_name: user.role_name,
    },
  };
}
