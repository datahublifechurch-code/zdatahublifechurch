"use client";

import { motion, AnimatePresence } from "framer-motion";
import {
  CloudOff,
  Cloud,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SyncState } from "@/lib/offline/sync-engine";

/**
 * Compact sync status indicator for the Gate Keeper top bar.
 * Shows online/offline, pending outbox count, and last-sync time.
 */
export function SyncStatusBadge({
  state,
  onResync,
  compact = false,
}: {
  state: SyncState;
  onResync: () => void;
  compact?: boolean;
}) {
  const offline = !state.online;
  const syncing = state.status === "syncing";
  const hasPending = state.pendingCount > 0;

  // Determine the dominant tone.
  let Icon = Cloud;
  let label = "Online";
  if (offline) {
    Icon = CloudOff;
    label = hasPending ? `Offline · ${state.pendingCount} queued` : "Offline";
  } else if (syncing) {
    Icon = RefreshCw;
    label = "Syncing…";
  } else if (hasPending) {
    Icon = Upload;
    label = `${state.pendingCount} syncing…`;
  } else if (state.status === "ready") {
    Icon = CheckCircle2;
    label = "Synced";
  } else if (state.status === "error") {
    Icon = AlertTriangle;
    label = "Sync error";
  }

  return (
    <button
      onClick={onResync}
      disabled={syncing}
      title={offline ? "Offline — check-ins are saved locally" : "Click to re-sync"}
      className={cn(
        "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
        offline
          ? "bg-warning-soft text-warning hover:opacity-80"
          : "bg-black/40 text-white backdrop-blur hover:bg-black/60",
        compact && "px-2 py-1",
      )}
    >
      <Icon className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
      <AnimatePresence mode="popLayout">
        <motion.span
          key={label}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.15 }}
        >
          {label}
        </motion.span>
      </AnimatePresence>
      {!offline && state.memberCount > 0 && (
        <span className={cn("opacity-70", offline ? "text-warning" : "text-white/70")}>
          · {state.memberCount}
        </span>
      )}
    </button>
  );
}
