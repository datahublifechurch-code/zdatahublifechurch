/**
 * Shared domain types. These mirror the SQLite/Postgres schema and are the
 * contract between the repository layer and the UI. When you migrate to
 * Supabase, these stay the same; only the repository implementation changes.
 */

export type RoleKey =
  | "super_admin"
  | "data_admin"
  | "senior_pastor_admin"
  | "church_admin"
  | "network_leader_admin"
  | "gate_keeper"
  | "member";

export interface Role {
  id: string;
  key: RoleKey;
  name: string;
  description: string | null;
  rank: number;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role_id: string;
  role_key?: RoleKey;
  role_name?: string;
  church_id: string | null;
  member_id: string | null;
  is_active: boolean;
  last_sign_in_at: string | null;
  created_at: string;
}

export interface Country {
  id: string;
  name: string;
  code: string | null;
}

export interface Province {
  id: string;
  country_id: string;
  name: string;
}

export interface City {
  id: string;
  province_id: string;
  name: string;
}

export interface Church {
  id: string;
  name: string;
  country_id: string;
  province_id: string;
  city_id: string;
  barangay: string | null;
  address: string | null;
  pastor_name: string | null;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  is_active: boolean;
  // joined fields
  country_name?: string;
  province_name?: string;
  city_name?: string;
  member_count?: number;
}

export interface NetworkLeader {
  id: string;
  full_name: string;
  church_id: string | null;
  network: string | null;
  member_id: string | null;
  church_name?: string;
  disciple_count?: number;
}

export interface Ministry {
  id: string;
  name: string;
}

export type MembershipStatus =
  | "Active / Regular Member"
  | "Volunteer"
  | "Inactive / Irregular Member"
  | "Re-engagement Needed"
  | "Visitor"
  | "Unknown";

export interface Member {
  id: string;
  legacy_user_id: string | null;
  member_code: string | null;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string | null;
  contact_number: string | null;
  gender: string | null;
  nationality: string | null;
  date_of_birth: string | null;
  blood_type: string | null;
  house_street: string | null;
  barangay: string | null;
  city: string | null;
  province_state: string | null;
  postal_zip: string | null;
  country: string | null;
  church_id: string | null;
  network: string | null;
  network_leader_id: string | null;
  lifegroup_leader: string | null;
  membership_status: string | null;
  formation_level: string | null;
  ministries_involved: string | null;
  occupation_status: string | null;
  marital_status: string | null;
  spouse_name: string | null;
  date_of_marriage: string | null;
  school_name: string | null;
  date_joined: string | null;
  registered_on: string | null;
  contact_blood_donation: boolean;
  contact_relief_campaigns: boolean;
  receive_activity_info: boolean;
  photo_url: string | null;
  qr_url: string | null;
  qr_payload: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // joined / computed fields
  church_name?: string;
  network_leader_name?: string;
  ministries?: Ministry[];
  age?: number;
}

export interface Service {
  id: string;
  church_id: string;
  name: string;
  day_of_week: number | null;
  start_time: string | null;
  category: string | null;
  is_active: boolean;
}

export interface ChurchEvent {
  id: string;
  church_id: string;
  service_id: string | null;
  name: string;
  event_date: string;
  start_time: string | null;
  category: string | null;
}

export type AttendanceMethod = "qr" | "manual" | "override";

export interface AttendanceLog {
  id: string;
  member_id: string;
  event_id: string;
  church_id: string;
  scanned_at: string;
  scan_date: string;
  method: AttendanceMethod;
  scanned_by: string | null;
  device_label: string | null;
  source: string;
  is_counted: boolean;
  created_at: string;
  // joined fields
  member_name?: string;
  member_photo?: string | null;
  member_code?: string | null;
  event_name?: string;
  church_name?: string;
}

export interface AttendanceSummary {
  member_id: string;
  church_id: string;
  scan_date: string;
  first_scan_at: string | null;
  last_scan_at: string | null;
  scan_count: number;
}

export interface AuditLog {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  detail: string | null;
  created_at: string;
}

// ===== Registration (pending self-registration) =====

export type RegistrationStatus = "pending" | "approved" | "rejected" | "merged";

export interface Registration {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string | null;
  mobile: string | null;
  birthday: string | null;
  barangay: string | null;
  city: string | null;
  country: string | null;
  church_id: string | null;
  church_name_text: string | null;
  network_leader_id: string | null;
  network_leader_name: string | null;
  status: RegistrationStatus;
  duplicate_of: string | null;
  duplicate_score: number;
  duplicate_reasons: string[];
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_member_id: string | null;
  qr_payload: string | null;
  submitted_at: string;
  created_at: string;
  updated_at: string;
  // joined fields
  church_name?: string;
  reviewer_name?: string;
  duplicate_member_name?: string;
}

// ===== Dashboard aggregate types =====

export interface GlobalStats {
  total_members: number;
  total_churches: number;
  total_countries: number;
  total_network_leaders: number;
  attendance_today: number;
  attendance_this_week: number;
  attendance_this_month: number;
  new_members_this_month: number;
  active_members: number;
  live_checkins: number; // check-ins in the last 10 minutes
}

export interface TimeSeriesPoint {
  date: string;
  label: string;
  value: number;
}

export interface CampusBreakdown {
  church_id: string;
  church_name: string;
  city_name: string;
  country_name: string;
  member_count: number;
  attendance_today: number;
}
