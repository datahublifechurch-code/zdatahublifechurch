"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera,
  CameraOff,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  XCircle,
  QrCode,
  Volume2,
  VolumeX,
  Users as UsersIcon,
  Loader2,
  ScanLine,
} from "lucide-react";
import { useQrScanner } from "@/components/gate/use-qr-scanner";
import { SyncStatusBadge } from "@/components/gate/sync-status";
import { useSyncEngine } from "@/lib/offline/sync-engine";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import { cn, formatTime, timeAgo } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

interface CheckInResponse {
  status: "accepted" | "already_counted" | "invalid";
  member?: {
    id: string;
    full_name: string;
    member_code: string | null;
    photo_url: string | null;
    church_name: string | null;
    network_leader_name: string | null;
  } | null;
  scanned_at?: string;
  scan_date?: string;
  message?: string;
}

interface SearchResult {
  id: string;
  full_name: string;
  member_code: string | null;
  photo_url: string | null;
  church_name?: string;
}

interface RecentLog {
  id: string;
  member_name: string;
  member_photo: string | null;
  member_code: string | null;
  event_name: string;
  church_name: string;
  is_counted: boolean;
  scanned_at: string;
}

type FlashState = { status: CheckInResponse["status"]; member: CheckInResponse["member"]; at: number } | null;

const STATUS_CONFIG = {
  accepted: { color: "success", icon: CheckCircle2, label: "Welcome!", bg: "bg-success", text: "text-success" },
  already_counted: { color: "warning", icon: AlertCircle, label: "Already checked in", bg: "bg-warning", text: "text-warning" },
  invalid: { color: "danger", icon: XCircle, label: "Not recognized", bg: "bg-danger", text: "text-danger" },
} as const;

/** Play a short tone for confirmation. Different pitch per status. */
function playTone(status: CheckInResponse["status"]) {
  try {
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctx = w.AudioContext || w.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    // High pleasant tone for accepted, lower for duplicates, harsh for invalid.
    osc.frequency.value = status === "accepted" ? 880 : status === "already_counted" ? 587 : 220;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => ctx.close();
  } catch {
    /* audio not available — silent fallback */
  }
}

export function GateKeeper({ churchId, churchName }: { churchId: string | null; churchName: string | null }) {
  const [cameraOn, setCameraOn] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [flash, setFlash] = React.useState<FlashState>(null);
  const [busy, setBusy] = React.useState(false);
  const [recent, setRecent] = React.useState<RecentLog[]>([]);
  const [soundOn, setSoundOn] = React.useState(true);
  const [manualOpen, setManualOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<SearchResult[]>([]);
  const [searching, setSearching] = React.useState(false);

  const videoRef = React.useRef<HTMLVideoElement>(null);
  const flashTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const { error: toastError, success: toastSuccess, info: toastInfo } = useToast();

  // Offline-first sync engine — owns roster cache, resolution, and outbox.
  const { state: syncState, sync, resolve, searchLocal, checkin: engineCheckin } = useSyncEngine(churchId);

  // Initial sync on mount, then keep cache warm.
  React.useEffect(() => {
    sync();
  }, [sync]);

  // Fetch the initial recent list, then poll every 8s for the live feed.
  const loadRecent = React.useCallback(async () => {
    try {
      const res = await fetch("/api/attendance/recent?limit=12");
      if (res.ok) setRecent((await res.json()).logs);
    } catch {
      /* offline-tolerant */
    }
  }, []);
  React.useEffect(() => {
    loadRecent();
    const t = setInterval(loadRecent, 8000);
    return () => clearInterval(t);
  }, [loadRecent]);

  // Submit a payload (from camera or manual) via the offline-first engine.
  const checkIn = React.useCallback(
    async (payload: string, method: "qr" | "manual" | "override" = "qr", memberId?: string) => {
      setBusy(true);
      try {
        // Resolve against the local cache first (works fully offline).
        const { member } = resolve(payload);
        // If a member id was passed (manual), prefer that via the cache lookup.
        const resolvedMember = memberId
          ? (resolve(memberId).member ?? member)
          : member;

        if (!resolvedMember) {
          if (soundOn) playTone("invalid");
          setFlash({ status: "invalid", member: null, at: Date.now() });
          if (flashTimer.current) clearTimeout(flashTimer.current);
          flashTimer.current = setTimeout(() => setFlash(null), 4000);
          return;
        }

        const outcome = await engineCheckin({
          member: resolvedMember,
          payload,
          method,
        });

        if (soundOn) playTone(outcome.status);
        setFlash({
          status: outcome.status,
          member: {
            id: outcome.member!.id,
            full_name: outcome.member!.full_name,
            member_code: outcome.member!.member_code,
            photo_url: outcome.member!.photo_url,
            church_name: churchName,
            network_leader_name: null,
          },
          at: Date.now(),
        });
        if (flashTimer.current) clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(null), 4000);

        if (outcome.source === "offline-queued") {
          toastInfo("Saved offline", outcome.message);
        } else if (outcome.status === "accepted" && outcome.source === "online") {
          toastSuccess("Checked in", outcome.message);
        }
        loadRecent();
      } catch {
        toastError("Check-in failed", "Please try again.");
      } finally {
        setBusy(false);
      }
    },
    [soundOn, loadRecent, toastError, toastInfo, toastSuccess, resolve, engineCheckin, churchName],
  );

  const onDecode = React.useCallback(
    (text: string) => {
      if (busy) return;
      checkIn(text, "qr");
    },
    [busy, checkIn],
  );

  useQrScanner(videoRef, onDecode, cameraOn);

  const startCamera = () => {
    setCameraError(null);
    setCameraOn(true);
    // Detect permission failures with a short grace period.
    setTimeout(() => {
      if (videoRef.current && !videoRef.current.videoWidth) {
        setCameraError("Camera not available. Allow camera access or use manual check-in.");
        setCameraOn(false);
      }
    }, 3000);
  };

  // Manual search — uses the local roster cache when offline, server when online.
  React.useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      // Offline → search the encrypted local cache (no network needed).
      if (!navigator.onLine) {
        setSearchResults(
          searchLocal(searchQuery).map((m) => ({
            id: m.id,
            full_name: m.full_name,
            member_code: m.member_code,
            photo_url: m.photo_url,
          })),
        );
        setSearching(false);
        return;
      }
      try {
        const res = await fetch(`/api/members?q=${encodeURIComponent(searchQuery)}&limit=8`);
        if (res.ok) {
          setSearchResults((await res.json()).members);
        } else {
          setSearchResults([]);
        }
      } catch {
        // Network failed — fall back to the local cache.
        setSearchResults(
          searchLocal(searchQuery).map((m) => ({
            id: m.id,
            full_name: m.full_name,
            member_code: m.member_code,
            photo_url: m.photo_url,
          })),
        );
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery, searchLocal]);

  const flashCfg = flash ? STATUS_CONFIG[flash.status] : null;
  const todayCount = recent.filter((r) => r.is_counted).length;

  return (
    <div className="grid h-[calc(100vh-7rem)] grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
      {/* ===== Scanner stage ===== */}
      <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-border bg-card">
        {/* Camera / idle */}
        <div className="relative flex-1 bg-zinc-950">
          <video
            ref={videoRef}
            className={cn("h-full w-full object-cover", !cameraOn && "hidden")}
            autoPlay
            playsInline
            muted
          />
          {!cameraOn && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-zinc-800 text-zinc-400">
                {cameraError ? <CameraOff className="h-9 w-9" /> : <Camera className="h-9 w-9" />}
              </div>
              <div>
                <p className="text-base font-semibold text-white">
                  {cameraError ? "Camera unavailable" : "Camera is off"}
                </p>
                <p className="mt-1 max-w-xs text-sm text-zinc-400">
                  {cameraError ?? "Start the camera to scan member QR codes at the gate."}
                </p>
              </div>
              <button
                onClick={startCamera}
                className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Camera className="h-4 w-4" /> Start Camera
              </button>
            </div>
          )}

          {/* Scanning overlay frame */}
          {cameraOn && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-56 w-56 max-w-[70%]">
                <div className="absolute left-0 top-0 h-10 w-10 rounded-tl-xl border-l-4 border-t-4 border-primary" />
                <div className="absolute right-0 top-0 h-10 w-10 rounded-tr-xl border-r-4 border-t-4 border-primary" />
                <div className="absolute bottom-0 left-0 h-10 w-10 rounded-bl-xl border-b-4 border-l-4 border-primary" />
                <div className="absolute bottom-0 right-0 h-10 w-10 rounded-br-xl border-b-4 border-r-4 border-primary" />
                <motion.div
                  className="absolute inset-x-2 h-0.5 bg-primary shadow-[0_0_12px_2px_var(--primary)]"
                  animate={{ top: ["8%", "92%", "8%"] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
            </div>
          )}

          {/* Top status bar */}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent p-4">
            <div className="flex items-center gap-2 text-white">
              {cameraOn ? (
                <Badge variant="success" className="animate-pulse-ring">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> LIVE
                </Badge>
              ) : (
                <Badge variant="muted" className="bg-zinc-800 text-zinc-300">
                  <ScanLine className="h-3 w-3" /> Idle
                </Badge>
              )}
              {churchName && <span className="text-sm font-medium text-white/90">{churchName}</span>}
            </div>
            <div className="flex items-center gap-2">
              <SyncStatusBadge state={syncState} onResync={sync} />
              <button
                onClick={() => setSoundOn((s) => !s)}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur transition-colors hover:bg-black/60"
                aria-label={soundOn ? "Mute" : "Unmute"}
              >
                {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              {cameraOn && (
                <button
                  onClick={() => setCameraOn(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur transition-colors hover:bg-black/60"
                  aria-label="Stop camera"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="flex items-center gap-3 border-t border-border bg-card p-4">
          <button
            onClick={() => setManualOpen((o) => !o)}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors",
              manualOpen ? "border-primary bg-accent text-primary" : "border-border hover:bg-muted",
            )}
          >
            <Search className="h-4 w-4" /> Manual Check-in
          </button>
        </div>

        {/* Manual search drawer */}
        <AnimatePresence>
          {manualOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-border"
            >
              <div className="p-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    autoFocus
                    placeholder="Type a name, email, or member ID…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                  {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                </div>
                {searchResults.length > 0 && (
                  <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
                    {searchResults.map((r) => (
                      <li key={r.id}>
                        <button
                          onClick={() => {
                            checkIn(r.id, "manual", r.id);
                            setManualOpen(false);
                            setSearchQuery("");
                          }}
                          className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted"
                        >
                          <Avatar name={r.full_name} src={r.photo_url} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{r.full_name}</div>
                            <div className="truncate text-xs text-muted-foreground">{r.member_code ?? r.church_name}</div>
                          </div>
                          <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ===== Side panel: live feed ===== */}
      <Surface className="flex flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <UsersIcon className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">Live Check-ins</h3>
          </div>
          <Badge variant="success">{todayCount} today</Badge>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {recent.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <QrCode className="h-8 w-8 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">No check-ins yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Scans will appear here in real time.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              <AnimatePresence initial={false}>
                {recent.map((log) => (
                  <motion.li
                    key={log.id}
                    layout
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted"
                  >
                    <Avatar name={log.member_name} src={log.member_photo} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{log.member_name}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{log.event_name}</div>
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      <Badge variant={log.is_counted ? "success" : "warning"} className="text-[10px]">
                        {log.is_counted ? "In" : "Dup"}
                      </Badge>
                      <span className="text-[10px] text-muted-foreground">{timeAgo(log.scanned_at)}</span>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </div>
      </Surface>

      {/* ===== Full-screen flash overlay ===== */}
      <AnimatePresence>
        {flash && flashCfg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6"
            style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}
            onClick={() => setFlash(null)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 24 }}
              className="w-full max-w-md overflow-hidden rounded-3xl bg-card text-center shadow-2xl"
            >
              <div className={cn("flex flex-col items-center px-8 py-8", flashCfg.bg)}>
                <flashCfg.icon className="h-16 w-16 text-white" />
                <p className="mt-3 text-2xl font-bold text-white">{flashCfg.label}</p>
              </div>
              <div className="px-8 py-6">
                {flash.member ? (
                  <>
                    <Avatar name={flash.member.full_name} src={flash.member.photo_url} size="2xl" className="mx-auto -mt-16 border-4 border-card shadow-lg" />
                    <h3 className="mt-3 text-xl font-bold">{flash.member.full_name}</h3>
                    {flash.member.member_code && (
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{flash.member.member_code}</p>
                    )}
                    {flash.member.church_name && (
                      <p className="mt-2 text-sm text-muted-foreground">{flash.member.church_name}</p>
                    )}
                    <p className="mt-4 text-sm">{formatTime(flash.at ? new Date(flash.at) : new Date())}</p>
                  </>
                ) : (
                  <p className="py-4 text-muted-foreground">This QR code is not recognized.</p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
