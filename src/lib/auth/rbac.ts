import type { RoleKey } from "@/lib/types";

/**
 * Role-Based Access Control.
 *
 * Roles are ranked; higher rank implies broader access. `can` is the single
 * permission gate used across server actions and route guards. Capabilities
 * are explicit so it's easy to audit and extend.
 */

export type Capability =
  | "dashboard:view_global"
  | "dashboard:view_any_church"
  | "members:view_global"
  | "members:view_church"
  | "members:view_network"
  | "members:manage"
  | "attendance:checkin"
  | "attendance:view"
  | "events:manage"
  | "churches:manage"
  | "users:manage"
  | "import:run"
  | "audit:view";

const CAPABILITIES: Record<RoleKey, Capability[]> = {
  super_admin: [
    "dashboard:view_global",
    "dashboard:view_any_church",
    "members:view_global",
    "members:view_church",
    "members:manage",
    "attendance:checkin",
    "attendance:view",
    "events:manage",
    "churches:manage",
    "users:manage",
    "import:run",
    "audit:view",
  ],
  data_admin: [
    "members:view_global",
    "members:view_church",
    "members:manage",
    "import:run",
    "attendance:view",
    "audit:view",
  ],
  senior_pastor_admin: [
    "dashboard:view_global",
    "dashboard:view_any_church",
    "members:view_global",
    "members:view_church",
    "attendance:view",
    "audit:view",
  ],
  church_admin: [
    "dashboard:view_any_church",
    "members:view_church",
    "members:manage",
    "attendance:checkin",
    "attendance:view",
    "events:manage",
  ],
  network_leader_admin: [
    "members:view_network",
    "attendance:view",
    "attendance:checkin",
  ],
  gate_keeper: ["attendance:checkin", "members:view_church"],
  member: [],
};

export function can(role: RoleKey, capability: Capability): boolean {
  return CAPABILITIES[role]?.includes(capability) ?? false;
}

export function canAny(role: RoleKey, capabilities: Capability[]): boolean {
  return capabilities.some((c) => can(role, c));
}

/** Human-readable role badge label. */
export const ROLE_LABELS: Record<RoleKey, string> = {
  super_admin: "Super Admin",
  data_admin: "Data Admin",
  senior_pastor_admin: "Senior Pastor",
  church_admin: "Campus Admin",
  network_leader_admin: "Network Leader",
  gate_keeper: "Gate Keeper",
  member: "Member",
};

/** Ordering for nav/permission displays. */
export const ROLE_ORDER: RoleKey[] = [
  "super_admin",
  "data_admin",
  "senior_pastor_admin",
  "church_admin",
  "network_leader_admin",
  "gate_keeper",
  "member",
];

/** A role can view a member if it has global/church/network view rights. */
export function canViewMember(role: RoleKey): boolean {
  return canAny(role, ["members:view_global", "members:view_church", "members:view_network"]);
}
