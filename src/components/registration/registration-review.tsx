"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  XCircle,
  GitMerge,
  AlertTriangle,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Loader2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Surface } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate, type IconType } from "@/lib/utils";
import type { Registration } from "@/lib/types";

/**
 * Interactive review card for a single registration. Lets the admin approve,
 * reject, or merge (if a duplicate was detected). Optimistic updates remove
 * the card from the pending list on success.
 */
export function RegistrationReview({
  registration,
  onResolved,
}: {
  registration: Registration;
  onResolved?: (id: string, status: string) => void;
}) {
  const { success, error: toastError } = useToast();
  const [busy, setBusy] = React.useState<null | "approve" | "reject" | "merge">(null);
  const [notes, setNotes] = React.useState("");
  const [expanded, setExpanded] = React.useState(false);
  const [resolved, setResolved] = React.useState<string | null>(null);

  const hasDuplicate = !!registration.duplicate_of && registration.duplicate_score >= 40;

  const decide = async (action: "approve" | "reject" | "merge") => {
    setBusy(action);
    try {
      const res = await fetch("/api/registrations/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          registration_id: registration.id,
          notes: notes.trim() || undefined,
          into_member_id: registration.duplicate_of ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toastError("Action failed", data.error || "Please try again.");
        return;
      }
      const label = action === "approve" ? "approved" : action === "reject" ? "rejected" : "merged";
      success(
        `Registration ${label}`,
        action === "approve"
          ? `${registration.full_name} is now a member.`
          : action === "merge"
            ? `Linked to existing member.`
            : `Marked as rejected.`,
      );
      setResolved(action);
      onResolved?.(registration.id, label);
    } catch {
      toastError("Network error", "Please try again.");
    } finally {
      setBusy(null);
    }
  };

  if (resolved) {
    return (
      <Surface className="flex items-center gap-3 border-success/30 bg-success-soft/30 p-4">
        {resolved === "approve" && <CheckCircle2 className="h-5 w-5 text-success" />}
        {resolved === "reject" && <XCircle className="h-5 w-5 text-danger" />}
        {resolved === "merge" && <GitMerge className="h-5 w-5 text-primary" />}
        <span className="text-sm font-medium">
          {registration.full_name} — {resolved}
        </span>
      </Surface>
    );
  }

  return (
    <Surface className="overflow-hidden">
      {hasDuplicate && (
        <div className="flex items-center gap-2 border-b border-warning/30 bg-warning-soft/40 px-4 py-2.5 text-warning">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="text-xs font-medium">
            Possible duplicate of{" "}
            <Link href={`/members/${registration.duplicate_of}`} className="underline">
              {registration.duplicate_member_name ?? "an existing member"}
            </Link>
            {" "}({registration.duplicate_reasons.join(", ") || "name match"})
          </span>
        </div>
      )}

      <div className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">{registration.full_name}</h3>
            <p className="text-xs text-muted-foreground">
              Submitted {formatDate(registration.submitted_at)}
              {registration.church_name && ` · ${registration.church_name}`}
            </p>
          </div>
          {hasDuplicate ? (
            <Badge variant="warning">Duplicate flag</Badge>
          ) : (
            <Badge variant="success">New</Badge>
          )}
        </div>

        {/* Contact details grid */}
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <Detail icon={Mail} label="Email" value={registration.email} />
          <Detail icon={Phone} label="Mobile" value={registration.mobile} />
          <Detail icon={Calendar} label="Birthday" value={registration.birthday ? formatDate(registration.birthday) : null} />
          <Detail icon={MapPin} label="Location" value={[registration.barangay, registration.city, registration.country].filter(Boolean).join(", ")} />
        </div>

        {registration.network_leader_name && (
          <div className="mt-2 text-sm">
            <span className="text-muted-foreground">Network Leader: </span>
            <span className="font-medium">{registration.network_leader_name}</span>
          </div>
        )}

        {/* Expandable notes */}
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-3 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? "Hide notes" : "Add review notes"}
        </button>
        {expanded && (
          <Input
            placeholder="Optional notes for this decision…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-2"
          />
        )}

        {/* Actions */}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="success"
            onClick={() => decide("approve")}
            disabled={!!busy}
          >
            {busy === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Approve
          </Button>
          {hasDuplicate && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => decide("merge")}
              disabled={!!busy}
            >
              {busy === "merge" ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitMerge className="h-4 w-4" />}
              Merge into existing
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => decide("reject")}
            disabled={!!busy}
            className={cn("text-danger hover:bg-danger-soft")}
          >
            {busy === "reject" ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
            Reject
          </Button>
        </div>
      </div>
    </Surface>
  );
}

function Detail({ icon: Icon, label, value }: { icon: IconType; label: string; value: string | null }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="text-muted-foreground">{label}:</span>
      <span className="truncate font-medium">{value || "—"}</span>
    </div>
  );
}
