import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getUserById } from "@/lib/data";
import type { RoleKey } from "@/lib/types";

/**
 * Session management.
 *
 * We issue a signed JWT in an httpOnly cookie. The JWT carries only the user
 * id + role key; the full record is re-read from the DB on each request so
 * role/permission changes take effect immediately.
 */

const COOKIE_NAME = "lc_session";
const secret = new TextEncoder().encode(process.env.SESSION_SECRET || "dev-secret-change-in-production");
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

interface SessionPayload {
  sub: string; // user id
  role: RoleKey;
}

export async function createSession(userId: string, role: RoleKey) {
  const token = await new SignJWT({ sub: userId, role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret);
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    return { sub: String(payload.sub), role: payload.role as RoleKey };
  } catch {
    return null;
  }
}

export interface SessionUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role_key: RoleKey;
  role_name: string;
  church_id: string | null;
  member_id: string | null;
}

/** Get the current authenticated user, or null. Server-only. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const sess = await readSession();
  if (!sess) return null;
  const u = await getUserById(sess.sub);
  if (!u || !u.is_active) return null;
  return {
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    avatar_url: u.avatar_url,
    role_key: u.role_key,
    role_name: u.role_name,
    church_id: u.church_id,
    member_id: u.member_id,
  };
}

export { COOKIE_NAME };
