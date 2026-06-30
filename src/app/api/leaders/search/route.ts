import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

/**
 * Network-leader autocomplete for the registration form. Public (no auth) so
 * visitors can pick their leader, but returns only names + church — no contact
 * info — to prevent free-text entry and protect privacy.
 *
 * Search while typing, matching leaders by name, returning church assignment.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().toLowerCase();

  if (q.length < 2) {
    return NextResponse.json({ leaders: [] });
  }

  const rows = getDb()
    .prepare(
      `SELECT nl.id, nl.full_name, c.name AS church_name, nl.network
       FROM network_leaders nl
       LEFT JOIN churches c ON c.id = nl.church_id
       WHERE LOWER(nl.full_name) LIKE ?
       ORDER BY
         CASE WHEN LOWER(nl.full_name) LIKE ? THEN 0 ELSE 1 END,
         nl.full_name
       LIMIT 12`,
    )
    .all(`%${q}%`, `${q}%`) as Array<{
      id: string;
      full_name: string;
      church_name: string | null;
      network: string | null;
    }>;

  return NextResponse.json({
    leaders: rows.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      church_name: r.church_name,
      network: r.network,
    })),
  });
}
