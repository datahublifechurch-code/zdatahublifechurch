import {
  LayoutDashboard,
  Users,
  Church,
  QrCode,
  CalendarDays,
  Network,
  Settings,
  ShieldCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import type { RoleKey } from "@/lib/types";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Roles allowed to see this item. Undefined = all authenticated users. */
  roles?: RoleKey[];
  /** Highlight as the primary action (e.g. Gate Keeper). */
  primary?: boolean;
}

/**
 * Sidebar navigation. Each item may be gated to specific roles. Items a role
 * can't use are hidden AND the route is server-guarded, so there's no way in
 * from either direction.
 */
export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Members", href: "/members", icon: Users },
  { label: "Campuses", href: "/campuses", icon: Church },
  { label: "Gate Keeper", href: "/gate", icon: QrCode, primary: true },
  { label: "Events", href: "/events", icon: CalendarDays },
  {
    label: "Registrations",
    href: "/registrations",
    icon: UserPlus,
    roles: ["super_admin", "data_admin", "church_admin"],
  },
  {
    label: "Leadership",
    href: "/leadership",
    icon: Network,
    roles: ["super_admin", "senior_pastor_admin", "data_admin"],
  },
  {
    label: "Audit Log",
    href: "/audit",
    icon: ShieldCheck,
    roles: ["super_admin", "data_admin", "senior_pastor_admin"],
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    roles: ["super_admin", "data_admin"],
  },
];

/** Filter nav items for a given role. */
export function navForRole(role: RoleKey): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(role));
}
