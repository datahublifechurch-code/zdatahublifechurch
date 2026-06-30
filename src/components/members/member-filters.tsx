"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Church, NetworkLeader } from "@/lib/types";

const STATUSES = [
  "Active / Regular Member",
  "Volunteer",
  "Full-time Worker",
  "Inactive / Irregular Member",
];

/**
 * Search + filter bar for the directory. Updates URL search params so the view
 * is shareable/bookmarkable and the server re-renders with the new filter set.
 */
export function MemberFilters({
  search,
  churchId,
  leaderId,
  status,
  churches,
  leaders,
  isGlobal,
}: {
  search: string;
  churchId: string;
  leaderId: string;
  status: string;
  churches: Church[];
  leaders: NetworkLeader[];
  isGlobal: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  }

  const selectClass =
    "h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const hasFilter = search || churchId || leaderId || status;

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search by name, email, or member ID…"
          defaultValue={search}
          onChange={(e) => update("q", e.target.value)}
          className="pl-9"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isGlobal && churches.length > 0 && (
          <select
            value={churchId}
            onChange={(e) => update("church_id", e.target.value)}
            className={selectClass}
            aria-label="Filter by campus"
          >
            <option value="">All campuses</option>
            {churches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        {leaders.length > 0 && (
          <select
            value={leaderId}
            onChange={(e) => update("leader_id", e.target.value)}
            className={selectClass}
            aria-label="Filter by network leader"
          >
            <option value="">All leaders</option>
            {leaders.slice(0, 100).map((l) => (
              <option key={l.id} value={l.id}>
                {l.full_name}
              </option>
            ))}
          </select>
        )}

        <select
          value={status}
          onChange={(e) => update("status", e.target.value)}
          className={selectClass}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        {hasFilter && (
          <button
            onClick={() => router.push(pathname, { scroll: false })}
            className="flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" /> Clear
          </button>
        )}
      </div>
    </div>
  );
}
