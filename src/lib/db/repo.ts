/**
 * Repository layer — the ONLY place that touches SQL.
 *
 * The UI and route handlers consume these typed functions. When you migrate to
 * Supabase, you replace the bodies of these functions with Supabase client
 * calls; the signatures and return types stay identical, so no UI code changes.
 *
 * Everything runs against the shared SQLite connection (see ./index).
 */

import { randomUUID } from "node:crypto";
import { getDb } from "./index";
import type {
  AuditLog,
  AttendanceLog,
  AttendanceSummary,
  Church,
  ChurchEvent,
  City,
  Country,
  GlobalStats,
  Member,
  Ministry,
  NetworkLeader,
  Province,
  Role,
  RoleKey,
  Service,
  TimeSeriesPoint,
  CampusBreakdown,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

/** Coerce a DB row (0/1, nulls) into booleans where the type expects them. */
function bool(v: unknown): boolean {
  return v === 1 || v === true || v === "1";
}

/** Map a raw member row (with optional joined columns) to the Member type. */
function mapMember(r: Row): Member {
  return {
    id: String(r.id),
    legacy_user_id: (r.legacy_user_id as string) ?? null,
    member_code: (r.member_code as string) ?? null,
    first_name: String(r.first_name ?? ""),
    last_name: String(r.last_name ?? ""),
    full_name: String(r.full_name ?? ""),
    email: (r.email as string) ?? null,
    contact_number: (r.contact_number as string) ?? null,
    gender: (r.gender as string) ?? null,
    nationality: (r.nationality as string) ?? null,
    date_of_birth: (r.date_of_birth as string) ?? null,
    blood_type: (r.blood_type as string) ?? null,
    house_street: (r.house_street as string) ?? null,
    barangay: (r.barangay as string) ?? null,
    city: (r.city as string) ?? null,
    province_state: (r.province_state as string) ?? null,
    postal_zip: (r.postal_zip as string) ?? null,
    country: (r.country as string) ?? null,
    church_id: (r.church_id as string) ?? null,
    network: (r.network as string) ?? null,
    network_leader_id: (r.network_leader_id as string) ?? null,
    lifegroup_leader: (r.lifegroup_leader as string) ?? null,
    membership_status: (r.membership_status as string) ?? null,
    formation_level: (r.formation_level as string) ?? null,
    ministries_involved: (r.ministries_involved as string) ?? null,
    occupation_status: (r.occupation_status as string) ?? null,
    marital_status: (r.marital_status as string) ?? null,
    spouse_name: (r.spouse_name as string) ?? null,
    date_of_marriage: (r.date_of_marriage as string) ?? null,
    school_name: (r.school_name as string) ?? null,
    date_joined: (r.date_joined as string) ?? null,
    registered_on: (r.registered_on as string) ?? null,
    contact_blood_donation: bool(r.contact_blood_donation),
    contact_relief_campaigns: bool(r.contact_relief_campaigns),
    receive_activity_info: bool(r.receive_activity_info),
    photo_url: (r.photo_url as string) ?? null,
    qr_url: (r.qr_url as string) ?? null,
    qr_payload: (r.qr_payload as string) ?? null,
    is_active: bool(r.is_active),
    notes: (r.notes as string) ?? null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    church_name: (r.church_name as string) ?? undefined,
    network_leader_name: (r.network_leader_name as string) ?? undefined,
    age: r.age != null ? Number(r.age) : computeAge(r.date_of_birth as string | null),
  };
}

/** Whole-year age from a DOB string; null if unknown/unparseable. */
function computeAge(dob: string | null): number | undefined {
  if (!dob) return undefined;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return undefined;
  return Math.floor((Date.now() - d.getTime()) / 31557600000);
}

const MEMBER_SELECT = /* sql */ `
  SELECT m.*, c.name AS church_name, nl.full_name AS network_leader_name
  FROM members m
  LEFT JOIN churches c ON c.id = m.church_id
  LEFT JOIN network_leaders nl ON nl.id = m.network_leader_id
`;

// ---------------------------------------------------------------------------
// Roles & Auth users
// ---------------------------------------------------------------------------

export function getRoles(): Role[] {
  return getDb()
    .prepare("SELECT * FROM roles ORDER BY rank")
    .all() as Role[];
}

export function getRoleByKey(key: RoleKey): Role | undefined {
  return getDb().prepare("SELECT * FROM roles WHERE key = ?").get(key) as Role | undefined;
}

export interface AuthUser {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  avatar_url: string | null;
  role_id: string;
  role_key: RoleKey;
  role_name: string;
  church_id: string | null;
  member_id: string | null;
  is_active: boolean;
  last_sign_in_at: string | null;
}

export function getUserByEmail(email: string): AuthUser | undefined {
  const row = getDb()
    .prepare(
      `SELECT u.*, r.key AS role_key, r.name AS role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE LOWER(u.email) = LOWER(?)`,
    )
    .get(email.trim().toLowerCase()) as Row | undefined;
  if (!row) return undefined;
  return {
    ...row,
    is_active: bool(row.is_active),
  } as AuthUser;
}

export function getUserById(id: string): AuthUser | undefined {
  const row = getDb()
    .prepare(
      `SELECT u.*, r.key AS role_key, r.name AS role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`,
    )
    .get(id) as Row | undefined;
  if (!row) return undefined;
  return { ...row, is_active: bool(row.is_active) } as AuthUser;
}

/** Look up a user by phone number (E.164 or local format). */
export function getUserByPhone(phone: string): AuthUser | undefined {
  const row = getDb()
    .prepare(
      `SELECT u.*, r.key AS role_key, r.name AS role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.phone = ? OR REPLACE(REPLACE(REPLACE(u.phone,'+',''),' ',''),'-','') = REPLACE(REPLACE(REPLACE(?,'+',''),' ',''),'-','')`,
    )
    .get(phone, phone) as Row | undefined;
  if (!row) return undefined;
  return { ...row, is_active: bool(row.is_active) } as AuthUser;
}

export function touchUserSignIn(id: string) {
  getDb()
    .prepare("UPDATE users SET last_sign_in_at = datetime('now') WHERE id = ?")
    .run(id);
}

export interface ListedUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  church_id: string | null;
  member_id: string | null;
  is_active: boolean;
  last_sign_in_at: string | null;
  created_at: string;
  role_key: RoleKey;
  role_name: string;
}

export function listUsers(): ListedUser[] {
  return getDb()
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.avatar_url, u.church_id, u.member_id,
              u.is_active, u.last_sign_in_at, u.created_at,
              r.key AS role_key, r.name AS role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       ORDER BY r.rank, u.full_name`,
    )
    .all()
    .map((r) => {
      const row = r as Row;
      return {
        id: String(row.id),
        email: String(row.email),
        full_name: String(row.full_name),
        avatar_url: (row.avatar_url as string) ?? null,
        church_id: (row.church_id as string) ?? null,
        member_id: (row.member_id as string) ?? null,
        is_active: bool(row.is_active),
        last_sign_in_at: (row.last_sign_in_at as string) ?? null,
        created_at: String(row.created_at),
        role_key: row.role_key as RoleKey,
        role_name: String(row.role_name),
      };
    });
}

// ---------------------------------------------------------------------------
// Organization hierarchy
// ---------------------------------------------------------------------------

export function getCountries(): Country[] {
  return getDb().prepare("SELECT * FROM countries ORDER BY name").all() as Country[];
}

export function getProvinces(countryId?: string): Province[] {
  const db = getDb();
  if (countryId) {
    return db.prepare("SELECT * FROM provinces WHERE country_id = ? ORDER BY name").all(countryId) as Province[];
  }
  return db.prepare("SELECT * FROM provinces ORDER BY name").all() as Province[];
}

export function getCities(provinceId?: string): City[] {
  const db = getDb();
  if (provinceId) {
    return db.prepare("SELECT * FROM cities WHERE province_id = ? ORDER BY name").all(provinceId) as City[];
  }
  return db.prepare("SELECT * FROM cities ORDER BY name").all() as City[];
}

export function getChurches(): Church[] {
  const rows = getDb()
    .prepare(
      `SELECT ch.*, co.name AS country_name, pr.name AS province_name, ci.name AS city_name,
              (SELECT COUNT(*) FROM members m WHERE m.church_id = ch.id) AS member_count
       FROM churches ch
       JOIN countries co ON co.id = ch.country_id
       JOIN provinces pr ON pr.id = ch.province_id
       JOIN cities ci ON ci.id = ch.city_id
       ORDER BY co.name, ci.name, ch.name`,
    )
    .all() as Row[];
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    country_id: String(r.country_id),
    province_id: String(r.province_id),
    city_id: String(r.city_id),
    barangay: (r.barangay as string) ?? null,
    address: (r.address as string) ?? null,
    pastor_name: (r.pastor_name as string) ?? null,
    timezone: String(r.timezone ?? "Asia/Manila"),
    latitude: (r.latitude as number) ?? null,
    longitude: (r.longitude as number) ?? null,
    is_active: bool(r.is_active),
    country_name: r.country_name as string,
    province_name: r.province_name as string,
    city_name: r.city_name as string,
    member_count: Number(r.member_count ?? 0),
  }));
}

export function getChurchById(id: string): Church | undefined {
  return getChurches().find((c) => c.id === id);
}

// ---------------------------------------------------------------------------
// Network leaders
// ---------------------------------------------------------------------------

export function getNetworkLeaders(): NetworkLeader[] {
  const rows = getDb()
    .prepare(
      `SELECT nl.*, c.name AS church_name,
              (SELECT COUNT(*) FROM members m WHERE m.network_leader_id = nl.id) AS disciple_count
       FROM network_leaders nl
       LEFT JOIN churches c ON c.id = nl.church_id
       ORDER BY nl.full_name`,
    )
    .all() as Row[];
  return rows.map((r) => ({
    id: String(r.id),
    full_name: String(r.full_name),
    church_id: (r.church_id as string) ?? null,
    network: (r.network as string) ?? null,
    member_id: (r.member_id as string) ?? null,
    church_name: (r.church_name as string) ?? undefined,
    disciple_count: Number(r.disciple_count ?? 0),
  }));
}

// ---------------------------------------------------------------------------
// Ministries
// ---------------------------------------------------------------------------

export function getMinistries(): Ministry[] {
  return getDb().prepare("SELECT * FROM ministries ORDER BY name").all() as Ministry[];
}

export function getMemberMinistries(memberId: string): Ministry[] {
  return getDb()
    .prepare(
      `SELECT mi.* FROM ministries mi
       JOIN member_ministries mm ON mm.ministry_id = mi.id
       WHERE mm.member_id = ? ORDER BY mi.name`,
    )
    .all(memberId) as Ministry[];
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export interface MemberQuery {
  search?: string;
  church_id?: string;
  network_leader_id?: string;
  membership_status?: string;
  ministry_id?: string;
  is_active?: boolean;
  limit?: number;
  offset?: number;
}

export function countMembers(q: MemberQuery = {}): number {
  const { where, params } = buildMemberWhere(q);
  const row = getDb()
    .prepare(`SELECT COUNT(*) AS n FROM members m ${where}`)
    .get(...params) as Row;
  return Number(row.n);
}

export function listMembers(q: MemberQuery = {}): Member[] {
  const { where, params } = buildMemberWhere(q);
  const limit = q.limit ?? 50;
  const offset = q.offset ?? 0;
  const rows = getDb()
    .prepare(`${MEMBER_SELECT} ${where} ORDER BY m.full_name LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as Row[];
  return rows.map(mapMember);
}

function buildMemberWhere(q: MemberQuery): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (q.search) {
    clauses.push(
      "(LOWER(m.full_name) LIKE ? OR LOWER(IFNULL(m.email,'')) LIKE ? OR IFNULL(m.member_code,'') LIKE ?)",
    );
    const s = `%${q.search.toLowerCase()}%`;
    params.push(s, s, `%${q.search}%`);
  }
  if (q.church_id) {
    clauses.push("m.church_id = ?");
    params.push(q.church_id);
  }
  if (q.network_leader_id) {
    clauses.push("m.network_leader_id = ?");
    params.push(q.network_leader_id);
  }
  if (q.membership_status) {
    clauses.push("m.membership_status = ?");
    params.push(q.membership_status);
  }
  if (q.is_active !== undefined) {
    clauses.push("m.is_active = ?");
    params.push(q.is_active ? 1 : 0);
  }
  if (q.ministry_id) {
    clauses.push("EXISTS (SELECT 1 FROM member_ministries mm WHERE mm.member_id = m.id AND mm.ministry_id = ?)");
    params.push(q.ministry_id);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

export function getMemberById(id: string): Member | undefined {
  const row = getDb().prepare(`${MEMBER_SELECT} WHERE m.id = ?`).get(id) as Row | undefined;
  if (!row) return undefined;
  const m = mapMember(row);
  m.ministries = getMemberMinistries(id);
  return m;
}

export function getMemberByCode(code: string): Member | undefined {
  const value = code.trim();
  // The physical DataHub QRs encode a URL like
  //   https://www.lifechurchdatahub.com/dl/5d3fc7?UserID=XXXX
  // Extract the UserID so it resolves against legacy_user_id.
  const m = value.match(/[?&]UserID=([^&]+)/i);
  const userId = m ? decodeURIComponent(m[1]!) : null;

  const row = getDb()
    .prepare(
      `${MEMBER_SELECT}
       WHERE m.member_code = ? OR m.qr_payload = ? OR m.legacy_user_id = ? OR m.id = ?`,
    )
    .get(value, value, userId ?? value, value) as Row | undefined;
  return row ? mapMember(row) : undefined;
}

// ---------------------------------------------------------------------------
// Services & Events
// ---------------------------------------------------------------------------

export function getServices(churchId?: string): Service[] {
  const db = getDb();
  const rows = churchId
    ? db.prepare("SELECT * FROM services WHERE church_id = ? ORDER BY day_of_week, start_time").all(churchId)
    : db.prepare("SELECT * FROM services ORDER BY church_id, day_of_week, start_time").all();
  return rows.map((r) => ({ ...(r as Row), is_active: bool((r as Row).is_active) })) as Service[];
}

export function getEvents(churchId?: string, limit = 50): ChurchEvent[] {
  const db = getDb();
  const rows = churchId
    ? db
        .prepare("SELECT * FROM events WHERE church_id = ? ORDER BY event_date DESC LIMIT ?")
        .all(churchId, limit)
    : db.prepare("SELECT * FROM events ORDER BY event_date DESC LIMIT ?").all(limit);
  return rows as ChurchEvent[];
}

export function getEventById(id: string): ChurchEvent | undefined {
  return getDb().prepare("SELECT * FROM events WHERE id = ?").get(id) as ChurchEvent | undefined;
}

/** Find or create an event for a church on a given date for a service. */
export function ensureEvent(opts: {
  churchId: string;
  serviceId?: string | null;
  name: string;
  date: string; // ISO yyyy-mm-dd
  startTime?: string | null;
  category?: string | null;
}): ChurchEvent {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM events WHERE church_id = ? AND name = ? AND event_date = ?")
    .get(opts.churchId, opts.name, opts.date) as ChurchEvent | undefined;
  if (existing) return existing;
  const id = randomUUID();
  db.prepare(
    `INSERT INTO events (id, church_id, service_id, name, event_date, start_time, category)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(id, opts.churchId, opts.serviceId ?? null, opts.name, opts.date, opts.startTime ?? null, opts.category ?? null);
  return getEventById(id)!;
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

export interface CheckinResult {
  log: AttendanceLog;
  status: "accepted" | "already_counted" | "invalid";
  member: Member | null;
}

/**
 * Record a check-in. Enforces the "one attendance per day" rule:
 *  - The FIRST scan for a member on a given day is `accepted` and counted.
 *  - Subsequent scans the SAME day are logged for audit but return
 *    `already_counted` (is_counted = 0) and do NOT increment summaries.
 */
export function recordCheckin(opts: {
  member: Member;
  eventId: string;
  churchId: string;
  method?: AttendanceLog["method"];
  scannedBy?: string | null;
  deviceLabel?: string | null;
  source?: string;
}): CheckinResult {
  const db = getDb();
  const now = new Date();
  const scannedAt = now.toISOString();
  const scanDate = now.toISOString().slice(0, 10);

  const existingToday = db
    .prepare("SELECT id FROM attendance_summaries WHERE member_id = ? AND scan_date = ?")
    .get(opts.member.id, scanDate);

  const isCounted = !existingToday ? 1 : 0;
  const status: CheckinResult["status"] = !existingToday ? "accepted" : "already_counted";

  const id = randomUUID();
  db.prepare(
    `INSERT INTO attendance_logs
      (id, member_id, event_id, church_id, scanned_at, scan_date, method, scanned_by, device_label, source, is_counted)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    opts.member.id,
    opts.eventId,
    opts.churchId,
    scannedAt,
    scanDate,
    opts.method ?? "qr",
    opts.scannedBy ?? null,
    opts.deviceLabel ?? null,
    opts.source ?? "online",
    isCounted,
  );

  // Maintain the daily summary (first scan writes, later scans bump scan_count).
  if (!existingToday) {
    db.prepare(
      `INSERT INTO attendance_summaries (id, member_id, church_id, scan_date, first_scan_at, last_scan_at, scan_count)
       VALUES (?,?,?,?,?,?,1)`,
    ).run(randomUUID(), opts.member.id, opts.churchId, scanDate, scannedAt, scannedAt);
  } else {
    db.prepare(
      `UPDATE attendance_summaries SET last_scan_at = ?, scan_count = scan_count + 1
       WHERE member_id = ? AND scan_date = ?`,
    ).run(scannedAt, opts.member.id, scanDate);
  }

  const log = db.prepare("SELECT * FROM attendance_logs WHERE id = ?").get(id) as AttendanceLog;
  return {
    log: { ...log, is_counted: bool(log.is_counted) },
    status,
    member: opts.member,
  };
}

export function getRecentAttendance(opts: { churchId?: string; limit?: number } = {}): AttendanceLog[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.*, m.full_name AS member_name, m.photo_url AS member_photo, m.member_code,
              e.name AS event_name, c.name AS church_name
       FROM attendance_logs a
       JOIN members m ON m.id = a.member_id
       JOIN events e ON e.id = a.event_id
       JOIN churches c ON c.id = a.church_id
       ${opts.churchId ? "WHERE a.church_id = ?" : ""}
       ORDER BY a.scanned_at DESC
       LIMIT ?`,
    )
    .all(...(opts.churchId ? [opts.churchId] : []), opts.limit ?? 20) as Row[];
  return rows.map((r) => ({ ...(r as object), is_counted: bool(r.is_counted) })) as AttendanceLog[];
}

export function getMemberAttendance(memberId: string, limit = 100): AttendanceLog[] {
  const rows = getDb()
    .prepare(
      `SELECT a.*, e.name AS event_name, c.name AS church_name
       FROM attendance_logs a
       JOIN events e ON e.id = a.event_id
       JOIN churches c ON c.id = a.church_id
       WHERE a.member_id = ?
       ORDER BY a.scanned_at DESC
       LIMIT ?`,
    )
    .all(memberId, limit) as Row[];
  return rows.map((r) => ({ ...(r as object), is_counted: bool(r.is_counted) })) as AttendanceLog[];
}

// ---------------------------------------------------------------------------
// Dashboard analytics
// ---------------------------------------------------------------------------

export function getGlobalStats(): GlobalStats {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const tenMinAgo = new Date(Date.now() - 10 * 60000).toISOString();

  const one = (sql: string, ...params: unknown[]) =>
    Number((db.prepare(sql).get(...params) as Row).n ?? 0);

  return {
    total_members: one("SELECT COUNT(*) AS n FROM members"),
    total_churches: one("SELECT COUNT(*) AS n FROM churches"),
    total_countries: one("SELECT COUNT(*) AS n FROM countries"),
    total_network_leaders: one("SELECT COUNT(*) AS n FROM network_leaders"),
    attendance_today: one("SELECT COUNT(*) AS n FROM attendance_summaries WHERE scan_date = ?", today),
    attendance_this_week: one(
      "SELECT COUNT(*) AS n FROM attendance_summaries WHERE scan_date >= ?",
      weekAgo,
    ),
    attendance_this_month: one(
      "SELECT COUNT(*) AS n FROM attendance_summaries WHERE scan_date >= ?",
      monthAgo,
    ),
    new_members_this_month: one(
      "SELECT COUNT(*) AS n FROM members WHERE created_at >= ?",
      monthAgo,
    ),
    active_members: one("SELECT COUNT(*) AS n FROM members WHERE is_active = 1"),
    live_checkins: one("SELECT COUNT(*) AS n FROM attendance_logs WHERE scanned_at >= ?", tenMinAgo),
  };
}

export function getChurchStats(churchId: string) {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const one = (sql: string, ...params: unknown[]) =>
    Number((db.prepare(sql).get(churchId, ...params) as Row).n ?? 0);

  return {
    total_members: one("SELECT COUNT(*) AS n FROM members WHERE church_id = ?"),
    active_members: one("SELECT COUNT(*) AS n FROM members WHERE church_id = ? AND is_active = 1"),
    attendance_today: one(
      "SELECT COUNT(*) AS n FROM attendance_summaries WHERE church_id = ? AND scan_date = ?",
      today,
    ),
    attendance_this_week: one(
      "SELECT COUNT(*) AS n FROM attendance_summaries WHERE church_id = ? AND scan_date >= ?",
      weekAgo,
    ),
    attendance_this_month: one(
      "SELECT COUNT(*) AS n FROM attendance_summaries WHERE church_id = ? AND scan_date >= ?",
      monthAgo,
    ),
    new_members_this_month: one(
      "SELECT COUNT(*) AS n FROM members WHERE church_id = ? AND created_at >= ?",
      monthAgo,
    ),
  };
}

/** Daily attendance trend for the last N days. */
export function getAttendanceTrend(days = 30, churchId?: string): TimeSeriesPoint[] {
  const db = getDb();
  const start = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT scan_date AS date, COUNT(*) AS value
       FROM attendance_summaries
       WHERE scan_date >= ? ${churchId ? "AND church_id = ?" : ""}
       GROUP BY scan_date ORDER BY scan_date`,
    )
    .all(start, ...(churchId ? [churchId] : [])) as Row[];

  // Fill missing days with 0 so the chart is continuous.
  const byDate = new Map(rows.map((r) => [String(r.date), Number(r.value)]));
  const out: TimeSeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    out.push({
      date: iso,
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      value: byDate.get(iso) ?? 0,
    });
  }
  return out;
}

/** Membership growth trend (cumulative members by registered/created date). */
export function getGrowthTrend(days = 90, churchId?: string): TimeSeriesPoint[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS value
       FROM members
       WHERE created_at IS NOT NULL ${churchId ? "AND church_id = ?" : ""}
       GROUP BY date ORDER BY date`,
    )
    .all(...(churchId ? [churchId] : [])) as Row[];

  const daily = new Map(rows.map((r) => [String(r.date), Number(r.value)]));
  const out: TimeSeriesPoint[] = [];
  let cumulative = 0;
  // Step from the earliest date we have up to today.
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    cumulative += daily.get(iso) ?? 0;
    out.push({
      date: iso,
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      value: cumulative,
    });
  }
  return out;
}

export function getCampusBreakdown(): CampusBreakdown[] {
  const all = getDb()
    .prepare(
      `SELECT ch.id AS church_id, ch.name AS church_name, ci.name AS city_name, co.name AS country_name,
              (SELECT COUNT(*) FROM members m WHERE m.church_id = ch.id) AS member_count,
              (SELECT COUNT(*) FROM attendance_summaries s WHERE s.church_id = ch.id AND s.scan_date = ?) AS attendance_today
       FROM churches ch
       JOIN cities ci ON ci.id = ch.city_id
       JOIN countries co ON co.id = ch.country_id
       ORDER BY member_count DESC`,
    )
    .all(new Date().toISOString().slice(0, 10)) as Row[];
  return all.map((r) => ({
    church_id: String(r.church_id),
    church_name: String(r.church_name),
    city_name: String(r.city_name),
    country_name: String(r.country_name),
    member_count: Number(r.member_count),
    attendance_today: Number(r.attendance_today),
  }));
}

export function getStatusBreakdown(churchId?: string): { status: string; count: number }[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT IFNULL(membership_status, 'Unknown') AS status, COUNT(*) AS count
       FROM members
       ${churchId ? "WHERE church_id = ?" : ""}
       GROUP BY membership_status ORDER BY count DESC`,
    )
    .all(...(churchId ? [churchId] : [])) as Row[];
  return rows.map((r) => ({ status: String(r.status), count: Number(r.count) }));
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export function writeAudit(opts: {
  actorUserId?: string | null;
  actorName?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  detail?: string | null;
}) {
  getDb()
    .prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_name, action, entity, entity_id, detail)
       VALUES (?,?,?,?,?,?,?)`,
    )
    .run(
      randomUUID(),
      opts.actorUserId ?? null,
      opts.actorName ?? null,
      opts.action,
      opts.entity ?? null,
      opts.entityId ?? null,
      opts.detail ?? null,
    );
}

export function getAuditLogs(limit = 50): AuditLog[] {
  return getDb()
    .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?")
    .all(limit) as AuditLog[];
}

// Re-export summary helpers for completeness.
export function getAttendanceSummaries(): AttendanceSummary[] {
  return getDb().prepare("SELECT * FROM attendance_summaries").all() as AttendanceSummary[];
}
