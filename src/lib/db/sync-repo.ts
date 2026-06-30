/**
 * Sync repository — server-side support for the offline Gate Keeper.
 *
 * Responsibilities:
 *  - Build the roster manifest (versioned) and full roster for a church.
 *  - Issue short-lived sync tokens the client uses to derive its AES-GCM key.
 *  - Apply a batch of offline check-ins idempotently (one-attendance-per-day).
 *
 * Roster versioning: derived from a hash of the church's members + their
 * critical fields, so any data change bumps the version and the client
 * re-syncs. Stored in a dedicated table so it survives restarts.
 */

import { randomUUID, createHash } from "node:crypto";
import { getDb } from "./index";
import { recordCheckin, ensureEvent, getServices, getMemberById } from "@/lib/data";

// ---------------------------------------------------------------------------
// Schema for the roster version cache (applied idempotently by getDb).
// ---------------------------------------------------------------------------

export function ensureSyncSchema() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS roster_versions (
      church_id TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      member_count INTEGER NOT NULL,
      generated_at TEXT NOT NULL,
      content_hash TEXT NOT NULL
    );
  `);
}

// ---------------------------------------------------------------------------
// Roster + manifest
// ---------------------------------------------------------------------------

export interface RosterMember {
  id: string;
  full_name: string;
  member_code: string | null;
  photo_url: string | null;
  qr_payload: string | null;
  /** The UserID embedded in the QR URL, for fast offline resolution. */
  user_id: string | null;
}

export interface RosterManifest {
  version: string;
  memberCount: number;
  generatedAt: string;
}

/** Compute a content hash for a church's roster so any change bumps version. */
function rosterContentHash(rows: RosterMember[]): string {
  const h = createHash("sha256");
  for (const r of rows) {
    h.update(`${r.id}|${r.full_name}|${r.member_code ?? ""}|${r.qr_payload ?? ""}|${r.photo_url ?? ""}\n`);
  }
  return h.digest("hex").slice(0, 16);
}

export async function getRosterManifest(churchId: string): Promise<RosterManifest> {
  const rows = await fetchRosterRows(churchId);
  const contentHash = rosterContentHash(rows);
  const { USE_SUPABASE } = await import("@/lib/supabase/client");

  if (USE_SUPABASE) {
    const { getSupabaseAdmin } = await import("@/lib/supabase/client");
    const sb = getSupabaseAdmin();
    const { data: cached } = await sb.from("roster_versions").select("*").eq("church_id", churchId).maybeSingle();
    if (cached && cached.content_hash === contentHash) {
      return { version: cached.version, memberCount: cached.member_count, generatedAt: cached.generated_at };
    }
    const version = randomUUID();
    const generatedAt = new Date().toISOString();
    await sb.from("roster_versions").upsert(
      { church_id: churchId, version, member_count: rows.length, generated_at: generatedAt, content_hash: contentHash },
      { onConflict: "church_id" },
    );
    return { version, memberCount: rows.length, generatedAt };
  }

  ensureSyncSchema();
  const db = getDb();
  const cached = db.prepare("SELECT * FROM roster_versions WHERE church_id = ?").get(churchId) as
    | { version: string; content_hash: string; member_count: number; generated_at: string }
    | undefined;
  if (cached && cached.content_hash === contentHash) {
    return { version: cached.version, memberCount: cached.member_count, generatedAt: cached.generated_at };
  }
  const version = randomUUID();
  const generatedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO roster_versions (church_id, version, member_count, generated_at, content_hash)
     VALUES (?,?,?,?,?)
     ON CONFLICT(church_id) DO UPDATE SET
       version=excluded.version, member_count=excluded.member_count,
       generated_at=excluded.generated_at, content_hash=excluded.content_hash`,
  ).run(churchId, version, rows.length, generatedAt, contentHash);
  return { version, memberCount: rows.length, generatedAt };
}

export async function getRoster(churchId: string): Promise<RosterMember[]> {
  return fetchRosterRows(churchId);
}

async function fetchRosterRows(churchId: string): Promise<RosterMember[]> {
  const { USE_SUPABASE } = await import("@/lib/supabase/client");

  if (USE_SUPABASE) {
    const { getSupabaseAdmin } = await import("@/lib/supabase/client");
    const sb = getSupabaseAdmin();
    const { data } = await sb
      .from("members")
      .select("id, full_name, member_code, photo_url, qr_payload, legacy_user_id")
      .eq("church_id", churchId)
      .eq("is_active", true)
      .order("full_name");
    return (data ?? []).map((r: Record<string, unknown>) => {
      const qr = r.qr_payload as string | null;
      const userId = qr ? (qr.match(/[?&]UserID=([^&]+)/i)?.[1] ?? null) : null;
      return {
        id: r.id as string,
        full_name: r.full_name as string,
        member_code: (r.member_code as string) ?? null,
        photo_url: (r.photo_url as string) ?? null,
        qr_payload: qr,
        user_id: userId ? decodeURIComponent(userId) : ((r.legacy_user_id as string) ?? null),
      };
    });
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, full_name, member_code, photo_url, qr_payload, legacy_user_id
       FROM members
       WHERE church_id = ? AND is_active = 1
       ORDER BY full_name`,
    )
    .all(churchId) as Array<{
      id: string;
      full_name: string;
      member_code: string | null;
      photo_url: string | null;
      qr_payload: string | null;
      legacy_user_id: string | null;
    }>;

  return rows.map((r) => {
    const userId = r.qr_payload ? (r.qr_payload.match(/[?&]UserID=([^&]+)/i)?.[1] ?? null) : null;
    return {
      id: r.id,
      full_name: r.full_name,
      member_code: r.member_code,
      photo_url: r.photo_url,
      qr_payload: r.qr_payload,
      user_id: userId ? decodeURIComponent(userId) : (r.legacy_user_id ?? null),
    };
  });
}

// ---------------------------------------------------------------------------
// Sync token (short-lived; client derives AES-GCM key from it)
// ---------------------------------------------------------------------------

/**
 * Issue a sync token. This is NOT the encryption key itself — the client mixes
 * it with a per-device secret (in localStorage) via PBKDF2 to derive the actual
 * AES-GCM key, so a leaked token alone can't decrypt a stolen device cache.
 */
export function issueSyncToken(userId: string, churchId: string): string {
  // Embed an issued timestamp; the client refreshes tokens periodically.
  const issued = Date.now();
  const raw = `${userId}:${churchId}:${issued}:${randomUUID()}`;
  return Buffer.from(raw).toString("base64url");
}

// ---------------------------------------------------------------------------
// Outbox application (idempotent)
// ---------------------------------------------------------------------------

export interface OutboxCheckin {
  client_id: string;
  member_id: string;
  payload: string;
  event_name?: string;
  scanned_at: string;
  scan_date: string;
  method: "qr" | "manual" | "override";
}

export interface OutboxResult {
  client_id: string;
  applied: boolean;
  status: "accepted" | "already_counted" | "invalid" | "duplicate";
}

export async function applyOutbox(opts: {
  churchId: string;
  scannedBy: string;
  checkins: OutboxCheckin[];
}): Promise<OutboxResult[]> {
  const results: OutboxResult[] = [];
  const { USE_SUPABASE } = await import("@/lib/supabase/client");

  for (const c of opts.checkins) {
    // Idempotency: claim this client_id. If already claimed, it's a duplicate.
    const isDuplicate = USE_SUPABASE
      ? await claimOutboxSupabase(c.client_id, opts.churchId)
      : claimOutboxSqlite(c.client_id, opts.churchId);
    if (isDuplicate) {
      results.push({ client_id: c.client_id, applied: false, status: "duplicate" });
      continue;
    }

    const member = await getMemberById(c.member_id);
    if (!member) {
      results.push({ client_id: c.client_id, applied: false, status: "invalid" });
      continue;
    }

    const services = await getServices(opts.churchId);
    const scanDay = new Date(c.scanned_at).getDay();
    const matched = services.find((s) => s.day_of_week === scanDay) ?? services[0];
    const evt = await ensureEvent({
      churchId: opts.churchId,
      serviceId: matched?.id ?? null,
      name: matched?.name ?? c.event_name ?? "Service",
      date: c.scan_date,
      startTime: matched?.start_time ?? null,
      category: matched?.category ?? null,
    });

    const result = await recordCheckin({
      member,
      eventId: evt.id,
      churchId: opts.churchId,
      method: c.method,
      scannedBy: opts.scannedBy,
      source: "offline-sync",
    });

    results.push({ client_id: c.client_id, applied: true, status: result.status });
  }
  return results;
}

/** Claim a client_id in Supabase. Returns true if it was ALREADY seen (duplicate). */
async function claimOutboxSupabase(clientId: string, churchId: string): Promise<boolean> {
  const { getSupabaseAdmin } = await import("@/lib/supabase/client");
  const sb = getSupabaseAdmin();
  // Check first, then insert. (Service-role serializable not guaranteed, but
  // the attendance_summaries unique constraint is the authoritative dedupe.)
  const { data: existing } = await sb.from("sync_outbox_seen").select("client_id").eq("client_id", clientId).maybeSingle();
  if (existing) return true;
  await sb.from("sync_outbox_seen").insert({ client_id: clientId, church_id: churchId });
  return false;
}

/** Claim a client_id in SQLite. Returns true if it was ALREADY seen (duplicate). */
function claimOutboxSqlite(clientId: string, churchId: string): boolean {
  ensureOutboxSchema();
  const db = getDb();
  const added = db.prepare("INSERT OR IGNORE INTO sync_outbox_seen (client_id, church_id) VALUES (?,?)").run(clientId, churchId);
  return added.changes === 0;
}

function ensureOutboxSchema() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_outbox_seen (
      client_id TEXT PRIMARY KEY,
      church_id TEXT,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_church ON sync_outbox_seen(church_id);
  `);
}
