"use client";

import * as React from "react";
import { Search, Check, Loader2, UserCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Leader {
  id: string;
  full_name: string;
  church_name: string | null;
  network: string | null;
}

/**
 * Network-leader autocomplete. Prevents free-text entry: a leader must be
 * picked from the results. Searches while typing and shows the church
 * assignment so the visitor confirms the right person.
 */
export function LeaderAutocomplete({
  value,
  onChange,
  error,
}: {
  value: { id: string; name: string } | null;
  onChange: (v: { id: string; name: string } | null) => void;
  error?: string;
}) {
  const [query, setQuery] = React.useState(value?.name ?? "");
  const [results, setResults] = React.useState<Leader[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [highlight, setHighlight] = React.useState(0);
  const containerRef = React.useRef<HTMLDivElement>(null);

  // Search while typing (debounced).
  React.useEffect(() => {
    if (value && query === value.name) return; // don't re-search the selected value
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/leaders/search?q=${encodeURIComponent(query)}`);
        if (res.ok) setResults((await res.json()).leaders);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [query, value]);

  // Close on outside click.
  React.useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const select = (leader: Leader) => {
    onChange({ id: leader.id, name: leader.full_name });
    setQuery(leader.full_name);
    setOpen(false);
  };

  const clear = () => {
    onChange(null);
    setQuery("");
    setResults([]);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      select(results[highlight]!);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            onChange(null);
            setOpen(true);
            setHighlight(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search your network leader…"
          className={cn("pl-9", value && "pr-16", error && "border-danger")}
          autoComplete="off"
        />
        {value && (
          <button
            type="button"
            onClick={clear}
            className="absolute right-2 top-1/2 flex h-6 -translate-y-1/2 items-center gap-1 rounded-full bg-success-soft px-2 text-[10px] font-medium text-success"
          >
            <Check className="h-3 w-3" /> Set
          </button>
        )}
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {open && results.length > 0 && (
        <div className="absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
          {results.map((r, i) => (
            <button
              key={r.id}
              type="button"
              onMouseEnter={() => setHighlight(i)}
              onClick={() => select(r)}
              className={cn(
                "flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors",
                i === highlight ? "bg-accent" : "hover:bg-muted",
              )}
            >
              <UserCircle2 className="h-7 w-7 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.full_name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {[r.network, r.church_name].filter(Boolean).join(" · ") || "LifeChurch"}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {open && !loading && query.trim().length >= 2 && results.length === 0 && (
        <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-border bg-card p-3 text-center text-xs text-muted-foreground shadow-lg">
          No leader found. Ask your campus admin to confirm the spelling.
        </div>
      )}

      {error && <p className="mt-1.5 text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}
