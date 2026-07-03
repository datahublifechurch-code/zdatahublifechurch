/**
 * Supabase-backed data access layer.
 *
 * This mirrors the SQLite repository (src/lib/db/repo.ts) function-for-function
 * but talks to Supabase Postgres + Storage. The app imports from `@/lib/data`
 * which re-exports either this or the SQLite repo based on USE_SUPABASE — so
 * switching backends is purely a config change. UI code never changes.
 *
 * All privileged writes use the admin client (service_role, bypasses RLS).
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase row shapes are dynamic */

import { randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/client";
import type {
  AuditLog,
  AttendanceLog,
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

const sb = () => getSupabaseAdmin();

// ---------- mappers (Supabase rows → domain types) ----------

function bool(v: unknown): boolean {
  return v === true || v === 1 || v === "1" || v === "t";
}

function mapMember(r: any): Member {
  return {
    id: String(r.id),
    legacy_user_id: r.legacy_user_id ?? null,
    member_code: r.member_code ?? null,
    first_name: r.first_name ?? "",
    last_name: r.last_name ?? "",
    full_name: r.full_name ?? "",
    email: r.email ?? null,
    contact_number: r.contact_number ?? null,
    gender: r.gender ?? null,
    nationality: r.nationality ?? null,
    date_of_birth: r.date_of_birth ?? null,
    blood_type: r.blood_type ?? null,
    house_street: r.house_street ?? null,
    barangay: r.barangay ?? null,
    city: r.city ?? null,
    province_state: r.province_state ?? null,
    postal_zip: r.postal_zip ?? null,
    country: r.country ?? null,
    church_id: r.church_id ?? null,
    network: r.network ?? null,
    network_leader_id: r.network_leader_id ?? null,
    lifegroup_leader: r.lifegroup_leader ?? null,
    membership_status: r.membership_status ?? null,
    formation_level: r.formation_level ?? null,
    ministries_involved: r.ministries_involved ?? null,
    occupation_status: r.occupation_status ?? null,
    marital_status: r.marital_status ?? null,
    spouse_name: r.spouse_name ?? null,
    date_of_marriage: r.date_of_marriage ?? null,
    school_name: r.school_name ?? null,
    date_joined: r.date_joined ?? null,
    registered_on: r.registered_on ?? null,
    contact_blood_donation: bool(r.contact_blood_donation),
    contact_relief_campaigns: bool(r.contact_relief_campaigns),
    receive_activity_info: bool(r.receive_activity_info),
    photo_url: r.photo_url ?? null,
    qr_url: r.qr_url ?? null,
    qr_payload: r.qr_payload ?? null,
    is_active: bool(r.is_active),
    notes: r.notes ?? null,
    created_at: r.created_at ?? "",
    updated_at: r.updated_at ?? "",
    church_name: r.churches?.name ?? undefined,
    network_leader_name: r.network_leaders?.full_name ?? undefined,
  };
}

// ---------- roles & users ----------

export async function getRoles(): Promise<Role[]> {
  const { data } = await sb().from("roles").select("*").order("rank");
  return (data ?? []) as Role[];
}
export async function getRoleByKey(key: RoleKey): Promise<Role | undefined> {
  const { data } = await sb().from("roles").select("*").eq("key", key).maybeSingle();
  return (data ?? undefined) as Role | undefined;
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

export async function getUserByEmail(email: string): Promise<AuthUser | undefined> {
  const { data } = await sb()
    .from("users")
    .select("*, roles(key, name)")
    .ilike("email", email.trim().toLowerCase())
    .limit(1)
    .single();
  if (!data) return undefined;
  const r = data as any;
  return {
    ...r,
    role_key: r.roles?.key,
    role_name: r.roles?.name,
    is_active: bool(r.is_active),
  };
}

export async function getUserById(id: string): Promise<AuthUser | undefined> {
  const { data } = await sb()
    .from("users")
    .select("*, roles(key, name)")
    .eq("id", id)
    .limit(1)
    .single();
  if (!data) return undefined;
  const r = data as any;
  return {
    ...r,
    role_key: r.roles?.key,
    role_name: r.roles?.name,
    is_active: bool(r.is_active),
  };
}

/** Look up a user by phone. Matches the stored value or a digits-only compare. */
export async function getUserByPhone(phone: string): Promise<AuthUser | undefined> {
  const digits = phone.replace(/[^\d]/g, "");
  // Try exact, then a LIKE on the last 10 digits (handles +63 vs 0 prefixes).
  let { data } = await sb().from("users").select("*, roles(key, name)").eq("phone", phone).limit(1);
  if (!data?.length) ({ data } = await sb().from("users").select("*, roles(key, name)").ilike("phone", `%${digits.slice(-10)}`).limit(1));
  if (!data?.length) return undefined;
  const r = data[0] as any;
  return {
    ...r,
    role_key: r.roles?.key,
    role_name: r.roles?.name,
    is_active: bool(r.is_active),
  };
}

export async function touchUserSignIn(id: string) {
  await sb().from("users").update({ last_sign_in_at: new Date().toISOString() }).eq("id", id);
}

export async function listUsers() {
  const { data } = await sb()
    .from("users")
    .select("id,email,full_name,avatar_url,church_id,member_id,is_active,last_sign_in_at,created_at,roles(key,name)")
    .order("full_name");
  return (data ?? []).map((u: any) => ({
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    avatar_url: u.avatar_url ?? null,
    church_id: u.church_id ?? null,
    member_id: u.member_id ?? null,
    is_active: bool(u.is_active),
    last_sign_in_at: u.last_sign_in_at ?? null,
    created_at: u.created_at ?? "",
    role_key: u.roles?.key,
    role_name: u.roles?.name,
  }));
}

// ---------- org hierarchy ----------

export async function getCountries(): Promise<Country[]> {
  const { data } = await sb().from("countries").select("*").order("name");
  return (data ?? []) as Country[];
}
export async function getProvinces(countryId?: string): Promise<Province[]> {
  let q = sb().from("provinces").select("*").order("name");
  if (countryId) q = q.eq("country_id", countryId);
  const { data } = await q;
  return (data ?? []) as Province[];
}
export async function getCities(provinceId?: string): Promise<City[]> {
  let q = sb().from("cities").select("*").order("name");
  if (provinceId) q = q.eq("province_id", provinceId);
  const { data } = await q;
  return (data ?? []) as City[];
}
export async function getChurches(): Promise<Church[]> {
  const { data } = await sb()
    .from("churches")
    .select("*, countries(name), provinces(name), cities(name)")
    .order("name");
  return (data ?? []).map((c: any) => ({
    id: c.id,
    name: c.name,
    country_id: c.country_id,
    province_id: c.province_id,
    city_id: c.city_id,
    barangay: c.barangay ?? null,
    address: c.address ?? null,
    pastor_name: c.pastor_name ?? null,
    timezone: c.timezone ?? "Asia/Manila",
    latitude: c.latitude ?? null,
    longitude: c.longitude ?? null,
    is_active: bool(c.is_active),
    country_name: c.countries?.name,
    province_name: c.provinces?.name,
    city_name: c.cities?.name,
    member_count: 0, // filled per-query where needed
  }));
}
export async function getChurchById(id: string): Promise<Church | undefined> {
  const all = await getChurches();
  return all.find((c) => c.id === id);
}

// ---------- network leaders ----------

export async function getNetworkLeaders(): Promise<NetworkLeader[]> {
  const { data } = await sb()
    .from("network_leaders")
    .select("*, churches(name)")
    .order("full_name");
  return (data ?? []).map((l: any) => ({
    id: l.id,
    full_name: l.full_name,
    church_id: l.church_id ?? null,
    network: l.network ?? null,
    member_id: l.member_id ?? null,
    church_name: l.churches?.name ?? undefined,
    disciple_count: 0,
  }));
}

// ---------- ministries ----------

export async function getMinistries(): Promise<Ministry[]> {
  const { data } = await sb().from("ministries").select("*").order("name");
  return (data ?? []) as Ministry[];
}

export async function getMemberMinistries(memberId: string): Promise<Ministry[]> {
  const { data } = await sb()
    .from("member_ministries")
    .select("ministries(*)")
    .eq("member_id", memberId);
  return (data ?? []).map((m: any) => m.ministries).filter(Boolean);
}

// ---------- members ----------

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

export async function countMembers(q: MemberQuery = {}): Promise<number> {
  let query = sb().from("members").select("id", { count: "exact", head: true });
  query = applyMemberFilters(query, q);
  const { count } = await query;
  return count ?? 0;
}

export async function listMembers(q: MemberQuery = {}): Promise<Member[]> {
  let query = sb()
    .from("members")
    .select("*, churches(name), network_leaders(full_name)", { count: "exact" });
  query = applyMemberFilters(query, q);
  query = query.order("full_name").limit(q.limit ?? 50).range(q.offset ?? 0, (q.offset ?? 0) + (q.limit ?? 50) - 1);
  const { data } = await query;
  return (data ?? []).map(mapMember);
}

function applyMemberFilters(query: any, q: MemberQuery): any {
  if (q.search) {
    const s = `%${q.search}%`;
    query = query.or(`full_name.ilike.${s},email.ilike.${s},member_code.ilike.${s}`);
  }
  if (q.church_id) query = query.eq("church_id", q.church_id);
  if (q.network_leader_id) query = query.eq("network_leader_id", q.network_leader_id);
  if (q.membership_status) query = query.eq("membership_status", q.membership_status);
  if (q.is_active !== undefined) query = query.eq("is_active", q.is_active);
  return query;
}

export async function getMemberById(id: string): Promise<Member | undefined> {
  const { data } = await sb()
    .from("members")
    .select("*, churches(name), network_leaders(full_name)")
    .eq("id", id)
    .single();
  if (!data) return undefined;
  const m = mapMember(data);
  m.ministries = await getMemberMinistries(id);
  return m;
}

export async function getMemberByCode(code: string): Promise<Member | undefined> {
  const value = code.trim();
  const m = value.match(/[?&]UserID=([^&]+)/i);
  const userId = m ? decodeURIComponent(m[1]!) : null;
  // Try QR payload (full URL), legacy_user_id, member_code, then id.
  let { data } = await sb().from("members").select("*, churches(name), network_leaders(full_name)").eq("qr_payload", value).limit(1);
  if (!data?.length && userId) ({ data } = await sb().from("members").select("*, churches(name), network_leaders(full_name)").eq("legacy_user_id", userId).limit(1));
  if (!data?.length) ({ data } = await sb().from("members").select("*, churches(name), network_leaders(full_name)").eq("member_code", value).limit(1));
  if (!data?.length) ({ data } = await sb().from("members").select("*, churches(name), network_leaders(full_name)").eq("id", value).limit(1));
  return data?.length ? mapMember(data[0]) : undefined;
}

// ---------- services & events ----------

export async function getServices(churchId?: string): Promise<Service[]> {
  let q = sb().from("services").select("*");
  if (churchId) q = q.eq("church_id", churchId);
  const { data } = await q.order("day_of_week").order("start_time");
  return (data ?? []).map((s: any) => ({ ...s, is_active: bool(s.is_active) }));
}

export async function getEvents(churchId?: string, limit = 50): Promise<ChurchEvent[]> {
  let q = sb().from("events").select("*");
  if (churchId) q = q.eq("church_id", churchId);
  const { data } = await q.order("event_date", { ascending: false }).limit(limit);
  return (data ?? []) as ChurchEvent[];
}

export async function getEventById(id: string): Promise<ChurchEvent | undefined> {
  const { data } = await sb().from("events").select("*").eq("id", id).single();
  return (data as ChurchEvent) ?? undefined;
}

export async function ensureEvent(opts: {
  churchId: string;
  serviceId?: string | null;
  name: string;
  date: string;
  startTime?: string | null;
  category?: string | null;
}): Promise<ChurchEvent> {
  const { data: existing } = await sb()
    .from("events")
    .select("*")
    .eq("church_id", opts.churchId)
    .eq("name", opts.name)
    .eq("event_date", opts.date)
    .limit(1)
    .maybeSingle();
  if (existing) return existing as ChurchEvent;
  const id = randomUUID();
  const { data } = await sb()
    .from("events")
    .insert({
      id,
      church_id: opts.churchId,
      service_id: opts.serviceId ?? null,
      name: opts.name,
      event_date: opts.date,
      start_time: opts.startTime ?? null,
      category: opts.category ?? null,
    })
    .select()
    .single();
  return data as ChurchEvent;
}

// ---------- attendance ----------

export interface CheckinResult {
  log: AttendanceLog;
  status: "accepted" | "already_counted" | "invalid";
  member: Member | null;
}

export async function recordCheckin(opts: {
  member: Member;
  eventId: string;
  churchId: string;
  method?: AttendanceLog["method"];
  scannedBy?: string | null;
  deviceLabel?: string | null;
  source?: string;
}): Promise<CheckinResult> {
  const now = new Date();
  const scannedAt = now.toISOString();
  const scanDate = now.toISOString().slice(0, 10);

  // Check if member already counted today.
  const { data: existing } = await sb()
    .from("attendance_summaries")
    .select("id")
    .eq("member_id", opts.member.id)
    .eq("scan_date", scanDate)
    .maybeSingle();

  const isCounted = !existing;
  const status: CheckinResult["status"] = !existing ? "accepted" : "already_counted";

  const id = randomUUID();
  const { data: logRow } = await sb()
    .from("attendance_logs")
    .insert({
      id,
      member_id: opts.member.id,
      event_id: opts.eventId,
      church_id: opts.churchId,
      scanned_at: scannedAt,
      scan_date: scanDate,
      method: opts.method ?? "qr",
      scanned_by: opts.scannedBy ?? null,
      device_label: opts.deviceLabel ?? null,
      source: opts.source ?? "online",
      is_counted: isCounted,
    })
    .select()
    .single();

  if (!existing) {
    await sb()
      .from("attendance_summaries")
      .insert({
        id: randomUUID(),
        member_id: opts.member.id,
        church_id: opts.churchId,
        scan_date: scanDate,
        first_scan_at: scannedAt,
        last_scan_at: scannedAt,
        scan_count: 1,
      });
  } else {
    await sb()
      .from("attendance_summaries")
      .update({ last_scan_at: scannedAt, scan_count: (await sb().from("attendance_summaries").select("scan_count").eq("member_id", opts.member.id).eq("scan_date", scanDate).single()).data?.scan_count + 1 })
      .eq("member_id", opts.member.id)
      .eq("scan_date", scanDate);
  }

  return {
    log: { ...(logRow as any), is_counted: bool((logRow as any)?.is_counted) },
    status,
    member: opts.member,
  };
}

export async function getRecentAttendance(opts: { churchId?: string; limit?: number } = {}): Promise<AttendanceLog[]> {
  let q = sb()
    .from("attendance_logs")
    .select("*, members(full_name, photo_url, member_code), events(name), churches(name)")
    .order("scanned_at", { ascending: false })
    .limit(opts.limit ?? 20);
  if (opts.churchId) q = q.eq("church_id", opts.churchId);
  const { data } = await q;
  return (data ?? []).map((r: any) => ({
    ...r,
    member_name: r.members?.full_name,
    member_photo: r.members?.photo_url,
    member_code: r.members?.member_code,
    event_name: r.events?.name,
    church_name: r.churches?.name,
    is_counted: bool(r.is_counted),
  }));
}

export async function getMemberAttendance(memberId: string, limit = 100): Promise<AttendanceLog[]> {
  const { data } = await sb()
    .from("attendance_logs")
    .select("*, events(name), churches(name)")
    .eq("member_id", memberId)
    .order("scanned_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((r: any) => ({
    ...r,
    event_name: r.events?.name,
    church_name: r.churches?.name,
    is_counted: bool(r.is_counted),
  }));
}

// ---------- analytics ----------

export async function getGlobalStats(): Promise<GlobalStats> {
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const tenMinAgo = new Date(Date.now() - 10 * 60000).toISOString();

  const count = async (table: string, column = "id", filter?: Record<string, string>) => {
    let q = sb().from(table).select(column, { count: "exact", head: true });
    if (filter) for (const [k, v] of Object.entries(filter)) q = q.gte(k, v);
    const { count: c } = await q;
    return c ?? 0;
  };

  return {
    total_members: await count("members"),
    total_churches: await count("churches"),
    total_countries: await count("countries"),
    total_network_leaders: await count("network_leaders"),
    attendance_today: await count("attendance_summaries", "id", { scan_date: today }),
    attendance_this_week: await count("attendance_summaries", "id", { scan_date: weekAgo }),
    attendance_this_month: await count("attendance_summaries", "id", { scan_date: monthAgo }),
    new_members_this_month: await count("members", "id", { created_at: monthAgo }),
    active_members: (await sb().from("members").select("id", { count: "exact", head: true }).eq("is_active", true)).count ?? 0,
    live_checkins: await count("attendance_logs", "id", { scanned_at: tenMinAgo }),
  };
}

export async function getChurchStats(churchId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const base = (col: string) => sb().from(col).select("id", { count: "exact", head: true }).eq("church_id", churchId);
  const todayQ = sb().from("attendance_summaries").select("id", { count: "exact", head: true }).eq("church_id", churchId).eq("scan_date", today);

  const [total, active, attToday, attWeek, attMonth, newMonth] = await Promise.all([
    base("members"),
    sb().from("members").select("id", { count: "exact", head: true }).eq("church_id", churchId).eq("is_active", true),
    todayQ,
    sb().from("attendance_summaries").select("id", { count: "exact", head: true }).eq("church_id", churchId).gte("scan_date", weekAgo),
    sb().from("attendance_summaries").select("id", { count: "exact", head: true }).eq("church_id", churchId).gte("scan_date", monthAgo),
    sb().from("members").select("id", { count: "exact", head: true }).eq("church_id", churchId).gte("created_at", monthAgo),
  ]);

  return {
    total_members: total.count ?? 0,
    active_members: active.count ?? 0,
    attendance_today: attToday.count ?? 0,
    attendance_this_week: attWeek.count ?? 0,
    attendance_this_month: attMonth.count ?? 0,
    new_members_this_month: newMonth.count ?? 0,
  };
}

export async function getAttendanceTrend(days = 30, churchId?: string): Promise<TimeSeriesPoint[]> {
  const start = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  let q = sb().from("attendance_summaries").select("scan_date").gte("scan_date", start);
  if (churchId) q = q.eq("church_id", churchId);
  const { data } = await q;
  const byDate = new Map<string, number>();
  for (const r of data ?? []) byDate.set(r.scan_date, (byDate.get(r.scan_date) ?? 0) + 1);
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

export async function getGrowthTrend(days = 90, churchId?: string): Promise<TimeSeriesPoint[]> {
  const start = new Date(Date.now() - (days * 86400000)).toISOString();
  let q = sb().from("members").select("created_at").gte("created_at", start);
  if (churchId) q = q.eq("church_id", churchId);
  const { data } = await q.order("created_at");
  const daily = new Map<string, number>();
  for (const r of data ?? []) {
    const iso = String(r.created_at).slice(0, 10);
    daily.set(iso, (daily.get(iso) ?? 0) + 1);
  }
  const out: TimeSeriesPoint[] = [];
  let cumulative = 0;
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

export async function getCampusBreakdown(): Promise<CampusBreakdown[]> {
  const churches = await getChurches();
  const today = new Date().toISOString().slice(0, 10);
  const out: CampusBreakdown[] = [];
  for (const c of churches) {
    const [{ count: members }, { count: att }] = await Promise.all([
      sb().from("members").select("id", { count: "exact", head: true }).eq("church_id", c.id),
      sb().from("attendance_summaries").select("id", { count: "exact", head: true }).eq("church_id", c.id).eq("scan_date", today),
    ]);
    out.push({
      church_id: c.id,
      church_name: c.name,
      city_name: c.city_name ?? "",
      country_name: c.country_name ?? "",
      member_count: members ?? 0,
      attendance_today: att ?? 0,
    });
  }
  return out.sort((a, b) => b.member_count - a.member_count);
}

export async function getStatusBreakdown(churchId?: string): Promise<{ status: string; count: number }[]> {
  let q = sb().from("members").select("membership_status");
  if (churchId) q = q.eq("church_id", churchId);
  const { data } = await q;
  const m = new Map<string, number>();
  for (const r of data ?? []) {
    const s = r.membership_status ?? "Unknown";
    m.set(s, (m.get(s) ?? 0) + 1);
  }
  return [...m.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count);
}

// ---------- audit ----------

export async function writeAudit(opts: {
  actorUserId?: string | null;
  actorName?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  detail?: string | null;
}) {
  await sb().from("audit_logs").insert({
    id: randomUUID(),
    actor_user_id: opts.actorUserId ?? null,
    actor_name: opts.actorName ?? null,
    action: opts.action,
    entity: opts.entity ?? null,
    entity_id: opts.entityId ?? null,
    detail: opts.detail ?? null,
  });
}

export async function getAuditLogs(limit = 50): Promise<AuditLog[]> {
  const { data } = await sb().from("audit_logs").select("*").order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as AuditLog[];
}

// Sync stubs (not used in Supabase mode; kept for type compat).
export function getAttendanceSummaries() {
  return [];
}
