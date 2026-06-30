/**
 * Database schema — mirrors the production PostgreSQL/Supabase schema 1:1.
 *
 * The same DDL runs on SQLite for local development. To move to Supabase, the
 * only changes are: replace `TEXT` UUIDs with Postgres-native `uuid DEFAULT
 * gen_random_uuid()`, and convert these `CREATE TABLE` statements into a
 * Supabase migration. The TypeScript repository layer (see src/lib/db/repo.ts)
 * stays identical.
 *
 * Design notes:
 *  - UUIDs stored as TEXT everywhere (Postgres-compatible uuid type on migrate).
 *  - Created/updated timestamps via triggers.
 *  - Soft foreign keys for the org hierarchy (country → province → city → church).
 *  - Attendance rule (one count per day) is enforced at read time via the
 *    `attendance_summaries` table + the repository query, while `attendance_logs`
 *    retains EVERY scan for full auditing.
 */

export const SCHEMA_SQL = /* sql */ `
-- ===== ENUM / LOOKUP: ROLES =====
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  rank INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ===== AUTH USERS =====
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  role_id TEXT NOT NULL REFERENCES roles(id),
  -- For scoped roles (church admin, network leader): the entity they manage.
  church_id TEXT,
  member_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_sign_in_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

-- ===== ORGANIZATION HIERARCHY =====
CREATE TABLE IF NOT EXISTS countries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS provinces (
  id TEXT PRIMARY KEY,
  country_id TEXT NOT NULL REFERENCES countries(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(country_id, name)
);

CREATE TABLE IF NOT EXISTS cities (
  id TEXT PRIMARY KEY,
  province_id TEXT NOT NULL REFERENCES provinces(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(province_id, name)
);

CREATE TABLE IF NOT EXISTS churches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country_id TEXT NOT NULL REFERENCES countries(id),
  province_id TEXT NOT NULL REFERENCES provinces(id),
  city_id TEXT NOT NULL REFERENCES cities(id),
  barangay TEXT,
  address TEXT,
  pastor_name TEXT,
  timezone TEXT DEFAULT 'Asia/Manila',
  latitude REAL,
  longitude REAL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_churches_city ON churches(city_id);
CREATE INDEX IF NOT EXISTS idx_churches_country ON churches(country_id);

-- ===== NETWORK LEADERS (disciplers) =====
CREATE TABLE IF NOT EXISTS network_leaders (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL UNIQUE,
  church_id TEXT REFERENCES churches(id),
  network TEXT,            -- e.g. "Women's Network", "Men's Network"
  member_id TEXT,          -- optional link if the leader is also a member
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_leaders_church ON network_leaders(church_id);

-- ===== MINISTRIES =====
CREATE TABLE IF NOT EXISTS ministries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS member_ministries (
  member_id TEXT NOT NULL REFERENCES members(id),
  ministry_id TEXT NOT NULL REFERENCES ministries(id),
  PRIMARY KEY (member_id, ministry_id)
);

-- ===== MEMBERS =====
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  -- Preserve legacy identity from the DataHub export.
  legacy_user_id TEXT,
  member_code TEXT UNIQUE,        -- human-friendly, e.g. 44-207-703-0001
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  contact_number TEXT,
  gender TEXT,
  nationality TEXT,
  date_of_birth TEXT,
  blood_type TEXT,

  -- Home address
  house_street TEXT,
  barangay TEXT,
  city TEXT,                      -- free-text home city (may differ from church city)
  province_state TEXT,
  postal_zip TEXT,
  country TEXT,

  -- Church assignment
  church_id TEXT REFERENCES churches(id),
  network TEXT,
  network_leader_id TEXT REFERENCES network_leaders(id),
  lifegroup_leader TEXT,

  -- Spiritual formation
  membership_status TEXT,         -- Active, Volunteer, Inactive, etc.
  formation_level TEXT,
  ministries_involved TEXT,       -- raw comma list from import (member_ministries is normalized)
  occupation_status TEXT,
  marital_status TEXT,
  spouse_name TEXT,
  date_of_marriage TEXT,
  school_name TEXT,

  -- Dates
  date_joined TEXT,
  registered_on TEXT,

  -- Consent flags
  contact_blood_donation INTEGER,
  contact_relief_campaigns INTEGER,
  receive_activity_info INTEGER,

  -- Media
  photo_url TEXT,
  qr_url TEXT,
  qr_payload TEXT,                -- value encoded in the QR (usually member_code)

  -- Admin
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_members_church ON members(church_id);
CREATE INDEX IF NOT EXISTS idx_members_leader ON members(network_leader_id);
CREATE INDEX IF NOT EXISTS idx_members_code ON members(member_code);
CREATE INDEX IF NOT EXISTS idx_members_name ON members(full_name);
CREATE INDEX IF NOT EXISTS idx_members_email ON members(email);

-- Member-ministry link (must come after members & ministries tables exist).
CREATE INDEX IF NOT EXISTS idx_member_min_member ON member_ministries(member_id);

-- ===== SERVICES & EVENTS =====
-- A "service" is a recurring schedule (e.g. "Sunday 8AM"); an "event" is a
-- single dated occurrence. Attendance is logged against events.
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id),
  name TEXT NOT NULL,            -- "Sunday Worship - 8AM"
  day_of_week INTEGER,           -- 0=Sun..6=Sat
  start_time TEXT,               -- "08:00"
  category TEXT,                 -- "Sunday Service", "Prayer", "Bible Study", "Youth"...
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_services_church ON services(church_id);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id),
  service_id TEXT REFERENCES services(id),
  name TEXT NOT NULL,
  event_date TEXT NOT NULL,      -- ISO date
  start_time TEXT,
  category TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_church_date ON events(church_id, event_date);
CREATE INDEX IF NOT EXISTS idx_events_date ON events(event_date);

-- ===== ATTENDANCE =====
-- Every single scan is recorded here (audit-grade).
CREATE TABLE IF NOT EXISTS attendance_logs (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  event_id TEXT NOT NULL REFERENCES events(id),
  church_id TEXT NOT NULL REFERENCES churches(id),
  scanned_at TEXT NOT NULL DEFAULT (datetime('now')),  -- ISO datetime
  scan_date TEXT NOT NULL,                            -- ISO date (local) for daily dedupe
  method TEXT NOT NULL DEFAULT 'qr',                  -- qr | manual | override
  scanned_by TEXT,                                    -- user id
  device_label TEXT,
  source TEXT DEFAULT 'online',                       -- online | offline-sync
  is_counted INTEGER NOT NULL DEFAULT 1,              -- whether it counts toward summary
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_att_member ON attendance_logs(member_id);
CREATE INDEX IF NOT EXISTS idx_att_event ON attendance_logs(event_id);
CREATE INDEX IF NOT EXISTS idx_att_church_date ON attendance_logs(church_id, scan_date);
CREATE INDEX IF NOT EXISTS idx_att_date ON attendance_logs(scan_date);
CREATE INDEX IF NOT EXISTS idx_att_member_date ON attendance_logs(member_id, scan_date);

-- Pre-aggregated daily counts (one row per member per day). This is what
-- powers the dashboards so we never recount multi-service days.
CREATE TABLE IF NOT EXISTS attendance_summaries (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  church_id TEXT NOT NULL REFERENCES churches(id),
  scan_date TEXT NOT NULL,
  first_scan_at TEXT,
  last_scan_at TEXT,
  scan_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE(member_id, scan_date)
);
CREATE INDEX IF NOT EXISTS idx_sum_church_date ON attendance_summaries(church_id, scan_date);
CREATE INDEX IF NOT EXISTS idx_sum_date ON attendance_summaries(scan_date);

-- ===== AUDIT LOG =====
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_name TEXT,
  action TEXT NOT NULL,           -- e.g. "member.checkin", "member.update"
  entity TEXT,
  entity_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- ===== REGISTRATIONS (pending self-registrations awaiting approval) =====
-- Stored separately from members until an admin approves. On approve, a real
-- member row is created, a QR is generated, and the registration is linked.
CREATE TABLE IF NOT EXISTS registrations (
  id TEXT PRIMARY KEY,
  -- Submitted data
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  mobile TEXT,
  birthday TEXT,
  barangay TEXT,
  city TEXT,
  country TEXT,
  -- Church + leadership preferences
  church_id TEXT REFERENCES churches(id),
  church_name_text TEXT,          -- the church name as typed (if no match)
  network_leader_id TEXT REFERENCES network_leaders(id),
  network_leader_name TEXT,       -- the leader name as selected
  -- Workflow
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected | merged
  duplicate_of TEXT REFERENCES members(id), -- set when status = merged
  duplicate_score INTEGER NOT NULL DEFAULT 0,
  duplicate_reasons TEXT,          -- JSON array of match reasons
  review_notes TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  -- After approval, the created member + qr
  created_member_id TEXT REFERENCES members(id),
  qr_payload TEXT,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reg_status ON registrations(status);
CREATE INDEX IF NOT EXISTS idx_reg_email ON registrations(email);
CREATE INDEX IF NOT EXISTS idx_reg_church ON registrations(church_id);

-- ===== UPDATED-AT TRIGGER =====
CREATE TRIGGER IF NOT EXISTS trg_users_updated
  AFTER UPDATE ON users FOR EACH ROW
  BEGIN
    UPDATE users SET updated_at = datetime('now') WHERE id = OLD.id;
  END;

CREATE TRIGGER IF NOT EXISTS trg_churches_updated
  AFTER UPDATE ON churches FOR EACH ROW
  BEGIN
    UPDATE churches SET updated_at = datetime('now') WHERE id = OLD.id;
  END;

CREATE TRIGGER IF NOT EXISTS trg_members_updated
  AFTER UPDATE ON members FOR EACH ROW
  BEGIN
    UPDATE members SET updated_at = datetime('now') WHERE id = OLD.id;
  END;
`;
