"use client";

/**
 * Sync engine — orchestrates the offline Gate Keeper's data flow.
 *
 * Flow:
 *  1. sync()          — check manifest; download roster if version stale;
 *                       push any pending outbox.
 *  2. resolve(payload)— look up a scanned QR against the local encrypted cache.
 *  3. checkin(...)    — if online, POST immediately; if offline, enqueue.
 *  4. pushOutbox()    — when back online, flush queued check-ins.
 *
 * The engine is a singleton hook used by the Gate Keeper UI.
 */

import * as React from "react";
import {
  loadRoster,
  saveRoster,
  enqueueCheckin,
  readOutbox,
  removeFromOutbox,
  outboxCount,
  clearOfflineCache,
  resetKey,
  type CachedRoster,
  type RosterMemberRecord,
  type OutboxCheckin,
} from "@/lib/offline/store";

export interface SyncState {
  status: "idle" | "syncing" | "ready" | "error";
  online: boolean;
  rosterVersion: string | null;
  memberCount: number;
  pendingCount: number;
  lastSyncedAt: string | null;
  error: string | null;
}

export interface ResolveResult {
  member: RosterMemberRecord | null;
  source: "cache" | "network";
}

export interface CheckinInput {
  member: RosterMemberRecord;
  payload: string;
  eventName?: string;
  method?: "qr" | "manual" | "override";
}

export interface CheckinOutcome {
  status: "accepted" | "already_counted" | "invalid";
  member: RosterMemberRecord | null;
  source: "online" | "offline-queued" | "offline-local-only";
  message: string;
}

interface CheckinResponse {
  status: CheckinOutcome["status"];
  member?: {
    id: string;
    full_name: string;
    member_code: string | null;
    photo_url: string | null;
    church_name: string | null;
    network_leader_name: string | null;
  } | null;
  message?: string;
}

const SEEN_TODAY_KEY = "lchub-seen-today";

/** Track members already counted today within this offline session. */
function loadSeenToday(): Set<string> {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const raw = sessionStorage.getItem(SEEN_TODAY_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { date: string; ids: string[] };
    if (parsed.date !== today) return new Set();
    return new Set(parsed.ids);
  } catch {
    return new Set();
  }
}
function saveSeenToday(ids: Set<string>) {
  sessionStorage.setItem(
    SEEN_TODAY_KEY,
    JSON.stringify({ date: new Date().toISOString().slice(0, 10), ids: [...ids] }),
  );
}

let syncToken: string | null = null;

export function useSyncEngine(churchId: string | null) {
  const [state, setState] = React.useState<SyncState>({
    status: "idle",
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
    rosterVersion: null,
    memberCount: 0,
    pendingCount: 0,
    lastSyncedAt: null,
    error: null,
  });

  // Track the seen-today set in a ref so it persists across renders.
  const seenRef = React.useRef<Set<string>>(loadSeenToday());
  const rosterRef = React.useRef<CachedRoster | null>(null);

  const update = React.useCallback((patch: Partial<SyncState>) => {
    setState((s) => ({ ...s, ...patch }));
  }, []);

  // ----- Online/offline listeners -----
  React.useEffect(() => {
    const on = () => {
      update({ online: true });
      // Back online → try to flush the outbox.
      pushOutboxRef.current();
    };
    const off = () => update({ online: false });
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- sync() -----
  const sync = React.useCallback(async () => {
    if (!churchId) return;
    update({ status: "syncing", error: null });
    try {
      // 1. Manifest
      const mRes = await fetch("/api/sync/manifest");
      if (!mRes.ok) throw new Error("Could not reach sync server.");
      const manifest = await mRes.json();
      syncToken = manifest.sync_token;

      // 2. Load cached roster to compare versions.
      let cached = syncToken ? await loadRoster(syncToken) : null;
      if (cached && cached.version === manifest.version) {
        rosterRef.current = cached;
        update({
          status: "ready",
          rosterVersion: cached.version,
          memberCount: cached.members.length,
        });
      } else {
        // 3. Version stale → re-download full roster.
        const rRes = await fetch("/api/sync/roster");
        if (!rRes.ok) throw new Error("Could not download roster.");
        const { roster } = await rRes.json();
        cached = {
          version: manifest.version,
          church_id: churchId,
          generated_at: manifest.generated_at,
          members: roster,
        };
        if (syncToken) await saveRoster(syncToken, cached);
        rosterRef.current = cached;
        update({
          status: "ready",
          rosterVersion: cached.version,
          memberCount: cached.members.length,
        });
      }

      // 4. Refresh outbox count.
      const pending = await outboxCount();
      update({ pendingCount: pending, lastSyncedAt: new Date().toISOString() });

      // 5. Push anything pending if online.
      await pushOutboxRef.current();
    } catch (e) {
      // Offline at sync time is fine if we already have a cache.
      const cached = rosterRef.current;
      if (cached) {
        update({ status: "ready", rosterVersion: cached.version, memberCount: cached.members.length, online: false });
      } else {
        update({ status: "error", error: e instanceof Error ? e.message : "Sync failed." });
      }
    }
  }, [churchId, update]);

  // ----- resolve(payload) -----
  const resolve = React.useCallback(
    (payload: string): ResolveResult => {
      const roster = rosterRef.current;
      if (!roster) return { member: null, source: "cache" };
      const value = payload.trim();
      const m = value.match(/[?&]UserID=([^&]+)/i);
      const userId = m ? decodeURIComponent(m[1]!) : null;

      const member =
        roster.members.find((x) => x.qr_payload === value) ??
        roster.members.find((x) => userId && x.user_id === userId) ??
        roster.members.find((x) => x.member_code === value) ??
        null;

      return { member, source: "cache" };
    },
    [],
  );

  // ----- searchLocal(query) — offline manual lookup against the cache -----
  const searchLocal = React.useCallback((query: string, limit = 8): RosterMemberRecord[] => {
    const roster = rosterRef.current;
    if (!roster) return [];
    const q = query.toLowerCase().trim();
    if (!q) return [];
    return roster.members
      .filter(
        (m) =>
          m.full_name.toLowerCase().includes(q) ||
          (m.member_code ?? "").toLowerCase().includes(q) ||
          (m.user_id ?? "").toLowerCase().includes(q),
      )
      .slice(0, limit);
  }, []);

  // ----- checkin(...) -----
  const checkin = React.useCallback(
    async (input: CheckinInput): Promise<CheckinOutcome> => {
      const { member } = input;
      const seen = seenRef.current;
      const isDuplicate = seen.has(member.id);

      // ONLINE path: POST immediately for authoritative server-side logic.
      if (navigator.onLine) {
        try {
          const res = await fetch("/api/attendance/check-in", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              memberId: member.id,
              payload: input.payload,
              method: input.method ?? "qr",
              eventName: input.eventName,
            }),
          });
          const data: CheckinResponse = await res.json();
          if (data.status === "accepted") {
            seen.add(member.id);
            saveSeenToday(seen);
          }
          return {
            status: data.status,
            member: {
              id: member.id,
              full_name: data.member?.full_name ?? member.full_name,
              member_code: data.member?.member_code ?? member.member_code,
              photo_url: data.member?.photo_url ?? member.photo_url,
              qr_payload: member.qr_payload,
              user_id: member.user_id,
            },
            source: "online",
            message: data.message ?? "",
          };
        } catch {
          // Network failed mid-request → fall through to offline queue.
        }
      }

      // OFFLINE path: enforce dedupe locally + enqueue for later sync.
      if (!isDuplicate) {
        seen.add(member.id);
        saveSeenToday(seen);
      }
      const now = new Date();
      const outboxItem: OutboxCheckin = {
        client_id: crypto.randomUUID(),
        member_id: member.id,
        payload: input.payload,
        event_name: input.eventName ?? "Service",
        scanned_at: now.toISOString(),
        scan_date: now.toISOString().slice(0, 10),
        method: input.method ?? "qr",
      };
      if (syncToken) {
        try {
          await enqueueCheckin(syncToken, outboxItem);
          const pending = await outboxCount();
          update({ pendingCount: pending });
        } catch {
          /* keep going even if enqueue fails */
        }
      }
      return {
        status: isDuplicate ? "already_counted" : "accepted",
        member,
        source: "offline-queued",
        message: isDuplicate
          ? "Already checked in today (offline) — logged."
          : "Saved offline — will sync when reconnected.",
      };
    },
    [update],
  );

  // ----- pushOutbox() -----
  // Assign via effect (not during render) so the immutability lint is satisfied.
  const pushOutboxRef = React.useRef<() => Promise<void>>(async () => {});
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    pushOutboxRef.current = async () => {
      if (!syncToken || !navigator.onLine) return;
      const pending = await readOutbox(syncToken);
      if (pending.length === 0) return;
      update({ status: "syncing" });
      try {
        const res = await fetch("/api/sync/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ checkins: pending }),
        });
        if (!res.ok) throw new Error("Push failed.");
        const { results } = await res.json();
        // Remove successfully processed items (applied OR duplicate).
        const toRemove = (results as { client_id: string; applied: boolean; status: string }[])
          .filter((r) => r.applied || r.status === "duplicate")
          .map((r) => r.client_id);
        await removeFromOutbox(toRemove);
        const remaining = await outboxCount();
        update({ pendingCount: remaining, status: "ready", lastSyncedAt: new Date().toISOString() });
      } catch {
        update({ status: "ready" });
      }
    };
  }, [update]);
  const pushOutbox = React.useCallback(() => pushOutboxRef.current(), []);

  return { state, sync, resolve, searchLocal, checkin, pushOutbox, resetKey };
}

/** Wipe local cache + device secret (call on sign-out). */
export async function purgeDeviceData() {
  resetKey();
  await clearOfflineCache();
  sessionStorage.removeItem(SEEN_TODAY_KEY);
}
