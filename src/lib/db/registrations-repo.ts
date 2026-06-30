/**
 * Registration repository — handles the self-registration → approval workflow.
 *
 * Duplicate detection runs on submit: we score a candidate against existing
 * members by name similarity, email, and mobile. The score + reasons are stored
 * so the reviewing admin sees exactly why a registration was flagged.
 *
 * On approval we create a real member row, generate a member code + QR payload,
 * and link the registration. QR images are generated client-side from the
 * payload (see /api/registrations/[id]/qr) so we don't store image blobs.
 */

import { randomUUID } from "node:crypto";
import { getDb } from "./index";
import { writeAudit } from "./repo";
import type { Registration, RegistrationStatus } from "@/lib/types";

// ---------------------------------------------------------------------------
// Normalization & duplicate scoring
// ---------------------------------------------------------------------------

/** Normalize a name for fuzzy comparison (lowercase, strip accents/punct/space). */
function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Normalize a mobile number to digits only (strip +, spaces, dashes). */
function normalizeMobile(s: string): string {
  return s.replace(/[^\d]/g, "").slice(-10);
}

/** Token-based name similarity in [0,1]: fraction of query tokens found in target. */
function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  // Exact substring is a strong signal.
  if (nb.includes(na) || na.includes(nb)) return 0.9;
  // Token overlap.
  const ta = new Set(na.match(/.{2,}/g) ?? []);
  const tb = new Set(nb.match(/.{2,}/g) ?? []);
  if (ta.size === 0 || tb.size === 0) return 0;
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  return common / Math.max(ta.size, tb.size);
}

export interface DuplicateMatch {
  member_id: string;
  full_name: string;
  email: string | null;
  member_code: string | null;
  score: number;
  reasons: string[];
}

export interface DuplicateReport {
  score: number;
  reasons: string[];
  best_match: DuplicateMatch | null;
}

/** Score a candidate registration against existing members. */
export function detectDuplicates(input: {
  firstName: string;
  lastName: string;
  email?: string | null;
  mobile?: string | null;
  birthday?: string | null;
}): DuplicateReport {
  const db = getDb();
  const fullName = `${input.firstName} ${input.lastName}`.trim();
  const emailNorm = (input.email ?? "").toLowerCase().trim();
  const mobileNorm = input.mobile ? normalizeMobile(input.mobile) : "";

  // Cheap pre-filter: pull members whose name/email/mobile could plausibly match.
  const candidates = db
    .prepare(
      `SELECT id, full_name, first_name, last_name, email, contact_number, date_of_birth, member_code
       FROM members
       WHERE LOWER(full_name) LIKE ? OR LOWER(IFNULL(email,'')) LIKE ?
       LIMIT 50`,
    )
    .all(`%${input.lastName.toLowerCase()}%`, `%${emailNorm}%`) as Array<{
      id: string;
      full_name: string;
      first_name: string;
      last_name: string;
      email: string | null;
      contact_number: string | null;
      date_of_birth: string | null;
      member_code: string | null;
    }>;

  let best: DuplicateMatch | null = null;
  let bestScore = 0;
  const allReasons = new Set<string>();

  for (const c of candidates) {
    const reasons: string[] = [];
    let score = 0;

    const sim = nameSimilarity(fullName, c.full_name);
    if (sim >= 0.85) {
      score += Math.round(sim * 60);
      reasons.push("Name match");
    } else if (sim >= 0.5) {
      score += Math.round(sim * 30);
    }

    if (emailNorm && c.email && c.email.toLowerCase() === emailNorm) {
      score += 40;
      reasons.push("Same email");
    }

    if (mobileNorm && c.contact_number) {
      const cm = normalizeMobile(c.contact_number);
      if (cm === mobileNorm && mobileNorm.length >= 7) {
        score += 35;
        reasons.push("Same mobile");
      }
    }

    if (input.birthday && c.date_of_birth && input.birthday === c.date_of_birth) {
      score += 15;
      reasons.push("Same birthday");
    }

    if (score > bestScore) {
      bestScore = score;
      best = {
        member_id: c.id,
        full_name: c.full_name,
        email: c.email,
        member_code: c.member_code,
        score,
        reasons,
      };
    }
    reasons.forEach((r) => allReasons.add(r));
  }

  return {
    score: bestScore,
    reasons: [...allReasons],
    best_match: bestScore >= 40 ? best : null,
  };
}

// ---------------------------------------------------------------------------
// Submit
// ---------------------------------------------------------------------------

export interface SubmitInput {
  first_name: string;
  last_name: string;
  email?: string;
  mobile?: string;
  birthday?: string;
  barangay?: string;
  city?: string;
  country?: string;
  church_id?: string | null;
  church_name_text?: string;
  network_leader_id?: string | null;
  network_leader_name?: string;
}

export interface SubmitResult {
  id: string;
  status: RegistrationStatus;
  duplicate: DuplicateReport;
}

export function submitRegistration(input: SubmitInput): SubmitResult {
  const db = getDb();
  const duplicate = detectDuplicates({
    firstName: input.first_name,
    lastName: input.last_name,
    email: input.email ?? null,
    mobile: input.mobile ?? null,
    birthday: input.birthday ?? null,
  });

  const id = randomUUID();
  const fullName = `${input.first_name} ${input.last_name}`.trim();
  db.prepare(
    `INSERT INTO registrations
      (id, first_name, last_name, full_name, email, mobile, birthday, barangay, city, country,
       church_id, church_name_text, network_leader_id, network_leader_name,
       status, duplicate_of, duplicate_score, duplicate_reasons)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    input.first_name,
    input.last_name,
    fullName,
    input.email ?? null,
    input.mobile ?? null,
    input.birthday ?? null,
    input.barangay ?? null,
    input.city ?? null,
    input.country ?? null,
    input.church_id ?? null,
    input.church_name_text ?? null,
    input.network_leader_id ?? null,
    input.network_leader_name ?? null,
    "pending",
    duplicate.best_match?.member_id ?? null,
    duplicate.score,
    JSON.stringify(duplicate.reasons),
  );

  writeAudit({
    action: "registration.submit",
    entity: "registrations",
    entityId: id,
    detail: `${fullName}${duplicate.best_match ? ` (possible duplicate of ${duplicate.best_match.full_name})` : ""}`,
  });

  return { id, status: "pending", duplicate };
}

// ---------------------------------------------------------------------------
// List / get
// ---------------------------------------------------------------------------

const REG_SELECT = `
  SELECT r.*,
    c.name AS church_name,
    u.full_name AS reviewer_name,
    dm.full_name AS duplicate_member_name
  FROM registrations r
  LEFT JOIN churches c ON c.id = r.church_id
  LEFT JOIN users u ON u.id = r.reviewed_by
  LEFT JOIN members dm ON dm.id = r.duplicate_of
`;

function mapReg(r: Record<string, unknown>): Registration {
  return {
    id: String(r.id),
    first_name: String(r.first_name),
    last_name: String(r.last_name),
    full_name: String(r.full_name),
    email: (r.email as string) ?? null,
    mobile: (r.mobile as string) ?? null,
    birthday: (r.birthday as string) ?? null,
    barangay: (r.barangay as string) ?? null,
    city: (r.city as string) ?? null,
    country: (r.country as string) ?? null,
    church_id: (r.church_id as string) ?? null,
    church_name_text: (r.church_name_text as string) ?? null,
    network_leader_id: (r.network_leader_id as string) ?? null,
    network_leader_name: (r.network_leader_name as string) ?? null,
    status: String(r.status) as RegistrationStatus,
    duplicate_of: (r.duplicate_of as string) ?? null,
    duplicate_score: Number(r.duplicate_score ?? 0),
    duplicate_reasons: r.duplicate_reasons ? JSON.parse(String(r.duplicate_reasons)) : [],
    review_notes: (r.review_notes as string) ?? null,
    reviewed_by: (r.reviewed_by as string) ?? null,
    reviewed_at: (r.reviewed_at as string) ?? null,
    created_member_id: (r.created_member_id as string) ?? null,
    qr_payload: (r.qr_payload as string) ?? null,
    submitted_at: String(r.submitted_at),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    church_name: (r.church_name as string) ?? undefined,
    reviewer_name: (r.reviewer_name as string) ?? undefined,
    duplicate_member_name: (r.duplicate_member_name as string) ?? undefined,
  };
}

export function listRegistrations(status?: RegistrationStatus): Registration[] {
  const db = getDb();
  const rows = status
    ? db.prepare(`${REG_SELECT} WHERE r.status = ? ORDER BY r.submitted_at DESC`).all(status)
    : db.prepare(`${REG_SELECT} ORDER BY r.submitted_at DESC`).all();
  return (rows as Record<string, unknown>[]).map(mapReg);
}

export function getRegistrationById(id: string): Registration | undefined {
  const row = getDb().prepare(`${REG_SELECT} WHERE r.id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapReg(row) : undefined;
}

export function countPending(): number {
  const row = getDb().prepare("SELECT COUNT(*) n FROM registrations WHERE status = 'pending'").get() as { n: number };
  return row.n;
}

// ---------------------------------------------------------------------------
// Approve / reject / merge
// ---------------------------------------------------------------------------

/** Generate a unique, human-friendly member code: CHURCH-COUNT format. */
function generateMemberCode(): string {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) n FROM members").get() as { n: number }).n + 1;
  return `MEM-${String(count).padStart(6, "0")}`;
}

export interface ApproveResult {
  member_id: string;
  member_code: string;
  qr_payload: string;
}

/** Approve a registration: create the member + generate code/QR, mark approved. */
export function approveRegistration(opts: {
  registrationId: string;
  reviewedBy: string;
  reviewerName: string;
  notes?: string;
}): ApproveResult | null {
  const db = getDb();
  const reg = getRegistrationById(opts.registrationId);
  if (!reg) return null;

  const memberId = randomUUID();
  const memberCode = generateMemberCode();
  // QR payload mirrors the existing DataHub format so it's consistent, but uses
  // our internal member id as the UserID. The QR image is rendered on demand.
  const qrPayload = `https://lchub.app/m?UserID=${memberId}`;

  db.prepare(
    `INSERT INTO members
      (id, member_code, first_name, last_name, full_name, email, contact_number,
       date_of_birth, barangay, city, country, church_id, network_leader_id,
       membership_status, qr_url, qr_payload, is_active, registered_on)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'Active / Regular Member', ?, ?, 1, date('now'))`,
  ).run(
    memberId,
    memberCode,
    reg.first_name,
    reg.last_name,
    reg.full_name,
    reg.email,
    reg.mobile,
    reg.birthday,
    reg.barangay,
    reg.city,
    reg.country,
    reg.church_id,
    reg.network_leader_id,
    `/members/${memberId}/qr`,
    qrPayload,
  );

  db.prepare(
    `UPDATE registrations
     SET status = 'approved', created_member_id = ?, qr_payload = ?,
         reviewed_by = ?, reviewed_at = datetime('now'),
         review_notes = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(memberId, qrPayload, opts.reviewedBy, opts.notes ?? null, opts.registrationId);

  writeAudit({
    actorUserId: opts.reviewedBy,
    actorName: opts.reviewerName,
    action: "registration.approve",
    entity: "registrations",
    entityId: opts.registrationId,
    detail: `${reg.full_name} → member ${memberCode}`,
  });

  return { member_id: memberId, member_code: memberCode, qr_payload: qrPayload };
}

/** Reject a registration. */
export function rejectRegistration(opts: {
  registrationId: string;
  reviewedBy: string;
  reviewerName: string;
  notes?: string;
}): void {
  const db = getDb();
  const reg = getRegistrationById(opts.registrationId);
  if (!reg) return;
  db.prepare(
    `UPDATE registrations
     SET status = 'rejected', reviewed_by = ?, reviewed_at = datetime('now'),
         review_notes = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(opts.reviewedBy, opts.notes ?? null, opts.registrationId);
  writeAudit({
    actorUserId: opts.reviewedBy,
    actorName: opts.reviewerName,
    action: "registration.reject",
    entity: "registrations",
    entityId: opts.registrationId,
    detail: `${reg.full_name}`,
  });
}

/** Merge a registration into an existing member (it was a duplicate). */
export function mergeRegistration(opts: {
  registrationId: string;
  intoMemberId: string;
  reviewedBy: string;
  reviewerName: string;
  notes?: string;
}): void {
  const db = getDb();
  const reg = getRegistrationById(opts.registrationId);
  if (!reg) return;
  db.prepare(
    `UPDATE registrations
     SET status = 'merged', duplicate_of = ?, reviewed_by = ?,
         reviewed_at = datetime('now'), review_notes = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(opts.intoMemberId, opts.reviewedBy, opts.notes ?? null, opts.registrationId);
  writeAudit({
    actorUserId: opts.reviewedBy,
    actorName: opts.reviewerName,
    action: "registration.merge",
    entity: "registrations",
    entityId: opts.registrationId,
    detail: `${reg.full_name} merged into ${opts.intoMemberId}`,
  });
}
