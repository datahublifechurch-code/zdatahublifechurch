import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getUserByEmail, touchUserSignIn } from "@/lib/data";
import { createSession } from "@/lib/auth/session";

export const runtime = "nodejs";

/** Sign in with email + password. Sets the session cookie on success. */
export async function POST(req: Request) {
  const { email, password } = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const user = await getUserByEmail(email);
  if (!user || !user.is_active) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  await createSession(user.id, user.role_key);
  await touchUserSignIn(user.id);
  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role_key: user.role_key,
      role_name: user.role_name,
    },
  });
}
