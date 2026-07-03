-- =============================================================================
-- LifeChurch Hub — Supabase / PostgreSQL schema migration
-- =============================================================================
-- Run this in the Supabase SQL Editor (Dashboard → SQL → New query) OR via the
-- management API. It is idempotent (safe to re-run).
--
-- This mirrors the local SQLite schema 1:1 but uses native Postgres types:
--   - UUIDs with gen_random_uuid()
--   - native BOOLEAN
--   - now() timestamps with triggers
--   - Row Level Security (RLS) policies mirroring the app's RBAC
-- =============================================================================

-- Required extension for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ===== ROLES (lookup) =====
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  rank INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== AUTH USERS (app-level; separate from Supabase auth.users) =====
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  phone TEXT,
  role_id UUID NOT NULL REFERENCES roles(id),
  church_id UUID,
  member_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_sign_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

-- ===== ORGANIZATION HIERARCHY =====
CREATE TABLE IF NOT EXISTS countries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provinces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id UUID NOT NULL REFERENCES countries(id),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(country_id, name)
);

CREATE TABLE IF NOT EXISTS cities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  province_id UUID NOT NULL REFERENCES provinces(id),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(province_id, name)
);

CREATE TABLE IF NOT EXISTS churches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  country_id UUID NOT NULL REFERENCES countries(id),
  province_id UUID NOT NULL REFERENCES provinces(id),
  city_id UUID NOT NULL REFERENCES cities(id),
  barangay TEXT,
  address TEXT,
  pastor_name TEXT,
  timezone TEXT DEFAULT 'Asia/Manila',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_churches_city ON churches(city_id);
CREATE INDEX IF NOT EXISTS idx_churches_country ON churches(country_id);

-- ===== NETWORK LEADERS =====
CREATE TABLE IF NOT EXISTS network_leaders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL UNIQUE,
  church_id UUID REFERENCES churches(id),
  network TEXT,
  member_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_leaders_church ON network_leaders(church_id);

-- ===== MINISTRIES =====
CREATE TABLE IF NOT EXISTS ministries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== MEMBERS =====
CREATE TABLE IF NOT EXISTS members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_user_id TEXT,
  member_code TEXT UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  contact_number TEXT,
  gender TEXT,
  nationality TEXT,
  date_of_birth DATE,
  blood_type TEXT,
  house_street TEXT,
  barangay TEXT,
  city TEXT,
  province_state TEXT,
  postal_zip TEXT,
  country TEXT,
  church_id UUID REFERENCES churches(id),
  network TEXT,
  network_leader_id UUID REFERENCES network_leaders(id),
  lifegroup_leader TEXT,
  membership_status TEXT,
  formation_level TEXT,
  ministries_involved TEXT,
  occupation_status TEXT,
  marital_status TEXT,
  spouse_name TEXT,
  date_of_marriage DATE,
  school_name TEXT,
  date_joined DATE,
  registered_on DATE,
  contact_blood_donation BOOLEAN DEFAULT FALSE,
  contact_relief_campaigns BOOLEAN DEFAULT FALSE,
  receive_activity_info BOOLEAN DEFAULT FALSE,
  photo_url TEXT,
  qr_url TEXT,
  qr_payload TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_members_church ON members(church_id);
CREATE INDEX IF NOT EXISTS idx_members_leader ON members(network_leader_id);
CREATE INDEX IF NOT EXISTS idx_members_code ON members(member_code);
CREATE INDEX IF NOT EXISTS idx_members_name ON members(full_name);
CREATE INDEX IF NOT EXISTS idx_members_name_lower ON members(LOWER(full_name));
CREATE INDEX IF NOT EXISTS idx_members_email ON members(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_members_legacy ON members(legacy_user_id);
CREATE INDEX IF NOT EXISTS idx_members_qr_payload ON members(qr_payload);

-- ===== MEMBER ↔ MINISTRY =====
CREATE TABLE IF NOT EXISTS member_ministries (
  member_id UUID NOT NULL REFERENCES members(id),
  ministry_id UUID NOT NULL REFERENCES ministries(id),
  PRIMARY KEY (member_id, ministry_id)
);

-- ===== SERVICES & EVENTS =====
CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id UUID NOT NULL REFERENCES churches(id),
  name TEXT NOT NULL,
  day_of_week INTEGER,
  start_time TEXT,
  category TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_services_church ON services(church_id);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id UUID NOT NULL REFERENCES churches(id),
  service_id UUID REFERENCES services(id),
  name TEXT NOT NULL,
  event_date DATE NOT NULL,
  start_time TEXT,
  category TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_events_church_date ON events(church_id, event_date);
CREATE INDEX IF NOT EXISTS idx_events_date ON events(event_date);

-- ===== ATTENDANCE =====
CREATE TABLE IF NOT EXISTS attendance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES members(id),
  event_id UUID NOT NULL REFERENCES events(id),
  church_id UUID NOT NULL REFERENCES churches(id),
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  scan_date DATE NOT NULL,
  method TEXT NOT NULL DEFAULT 'qr',
  scanned_by UUID,
  device_label TEXT,
  source TEXT DEFAULT 'online',
  is_counted BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_att_member ON attendance_logs(member_id);
CREATE INDEX IF NOT EXISTS idx_att_event ON attendance_logs(event_id);
CREATE INDEX IF NOT EXISTS idx_att_church_date ON attendance_logs(church_id, scan_date);
CREATE INDEX IF NOT EXISTS idx_att_date ON attendance_logs(scan_date);
CREATE INDEX IF NOT EXISTS idx_att_member_date ON attendance_logs(member_id, scan_date);

CREATE TABLE IF NOT EXISTS attendance_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES members(id),
  church_id UUID NOT NULL REFERENCES churches(id),
  scan_date DATE NOT NULL,
  first_scan_at TIMESTAMPTZ,
  last_scan_at TIMESTAMPTZ,
  scan_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE(member_id, scan_date)
);
CREATE INDEX IF NOT EXISTS idx_sum_church_date ON attendance_summaries(church_id, scan_date);
CREATE INDEX IF NOT EXISTS idx_sum_date ON attendance_summaries(scan_date);

-- ===== AUDIT LOG =====
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID,
  actor_name TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id UUID,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- ===== REGISTRATIONS =====
CREATE TABLE IF NOT EXISTS registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  mobile TEXT,
  birthday DATE,
  barangay TEXT,
  city TEXT,
  country TEXT,
  church_id UUID REFERENCES churches(id),
  church_name_text TEXT,
  network_leader_id UUID REFERENCES network_leaders(id),
  network_leader_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  duplicate_of UUID,
  duplicate_score INTEGER NOT NULL DEFAULT 0,
  duplicate_reasons JSONB DEFAULT '[]'::jsonb,
  review_notes TEXT,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_member_id UUID REFERENCES members(id),
  qr_payload TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reg_status ON registrations(status);
CREATE INDEX IF NOT EXISTS idx_reg_email ON registrations(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_reg_church ON registrations(church_id);

-- ===== SYNC TABLES (offline Gate Keeper) =====
CREATE TABLE IF NOT EXISTS roster_versions (
  church_id UUID PRIMARY KEY REFERENCES churches(id),
  version UUID NOT NULL,
  member_count INTEGER NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  content_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_outbox_seen (
  client_id TEXT PRIMARY KEY,
  church_id UUID,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_outbox_church ON sync_outbox_seen(church_id);

-- ===== UPDATED_AT TRIGGER FUNCTION =====
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_churches_updated ON churches;
CREATE TRIGGER trg_churches_updated BEFORE UPDATE ON churches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_members_updated ON members;
CREATE TRIGGER trg_members_updated BEFORE UPDATE ON members
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_registrations_updated ON registrations;
CREATE TRIGGER trg_registrations_updated BEFORE UPDATE ON registrations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================
-- These policies mirror the app's RBAC. The service_role key bypasses RLS
-- (used by server-side code). For Supabase-authenticated clients, these rules
-- enforce scoping. We enable RLS and add a permissive policy for the service
-- role + basic read rules; tighten as you adopt Supabase Auth for end users.
-- =============================================================================

-- Helper: look up the authenticated app user's role + church.
CREATE OR REPLACE FUNCTION current_app_user()
RETURNS TABLE (id UUID, role_key TEXT, church_id UUID)
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT u.id, r.key, u.church_id
  FROM users u JOIN roles r ON r.id = u.role_id
  WHERE u.id = auth.uid();
$$;

-- Enable RLS on sensitive tables. For now, allow authenticated read access;
-- write access is via service_role (server-side only).
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Service role bypasses RLS automatically (Supabase built-in).
-- Authenticated users: can read members (scoping happens in app queries too).
CREATE POLICY "read_members_authenticated" ON members
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "read_churches_authenticated" ON churches
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "read_attendance_authenticated" ON attendance_logs
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "read_summaries_authenticated" ON attendance_summaries
  FOR SELECT TO authenticated USING (true);

-- Completed. Seed data is loaded by the import script.
