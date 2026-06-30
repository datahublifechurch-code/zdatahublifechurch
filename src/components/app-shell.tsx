"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Church,
  LogOut,
  Menu,
  X,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { navForRole } from "@/components/nav";
import { ROLE_LABELS } from "@/lib/auth/rbac";
import type { RoleKey } from "@/lib/types";

interface AppShellUser {
  full_name: string;
  email: string;
  role_key: RoleKey;
  church_id: string | null;
  avatar_url?: string | null;
}

export function AppShell({
  user,
  children,
}: {
  user: AppShellUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const nav = navForRole(user.role_key);

  // Close the mobile drawer on route change.
  React.useEffect(() => setMobileOpen(false), [pathname]);

  const handleSignOut = async () => {
    // Purge any offline cache (roster/outbox) so device data doesn't persist
    // after a gate keeper signs out on a shared device.
    try {
      const { purgeDeviceData } = await import("@/lib/offline/sync-engine");
      await purgeDeviceData();
    } catch {
      /* offline module not loaded — ignore */
    }
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/sign-in");
    router.refresh();
  };

  const SidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <Link href="/dashboard" className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Church className="h-5 w-5" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-tight">LifeChurch Hub</div>
          <div className="text-[11px] text-muted-foreground">Global Platform</div>
        </div>
      </Link>

      {/* Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return <NavLink key={item.href} item={item} active={active} />;
        })}
      </nav>

      {/* User card */}
      <div className="border-t border-border p-3">
        <UserMenu user={user} onSignOut={handleSignOut} />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-border bg-sidebar lg:block">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-border bg-sidebar animate-fade-in">
            <button
              className="absolute right-3 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

function NavLink({ item, active }: { item: { label: string; href: string; icon: LucideIcon; primary?: boolean }; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={cn(
        "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : item.primary
            ? "bg-accent text-accent-foreground hover:bg-accent/70"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span>{item.label}</span>
      {item.primary && !active && (
        <Badge variant="default" className="ml-auto bg-primary/15 text-primary">Live</Badge>
      )}
    </Link>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <button
        onClick={onMenu}
        className="rounded-md p-2 text-muted-foreground hover:bg-muted lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="flex-1" />
      <ThemeToggle />
    </header>
  );
}

function UserMenu({ user, onSignOut }: { user: AppShellUser; onSignOut: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted"
      >
        <Avatar name={user.full_name} src={user.avatar_url} size="sm" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-semibold">{user.full_name}</div>
          <div className="truncate text-[11px] text-muted-foreground">{ROLE_LABELS[user.role_key]}</div>
        </div>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute inset-x-0 bottom-full mb-2 rounded-lg border border-border bg-card p-1 shadow-lg">
          <div className="px-3 py-2 text-[11px] text-muted-foreground">{user.email}</div>
          <button
            onClick={onSignOut}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-danger hover:bg-danger-soft"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
