import { cn } from "@/lib/utils";
import { Surface } from "@/components/ui/surface";
import type { LucideIcon } from "lucide-react";

type Tone = "primary" | "success" | "warning" | "danger" | "neutral";

const toneClasses: Record<Tone, { icon: string }> = {
  primary: { icon: "bg-accent text-primary" },
  success: { icon: "bg-success-soft text-success" },
  warning: { icon: "bg-warning-soft text-warning" },
  danger: { icon: "bg-danger-soft text-danger" },
  neutral: { icon: "bg-muted text-muted-foreground" },
};

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "primary",
  hint,
  delta,
  className,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: Tone;
  hint?: string;
  delta?: { value: string; positive: boolean };
  className?: string;
}) {
  const t = toneClasses[tone];
  return (
    <Surface className={cn("p-5", className)}>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", t.icon)}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {delta && (
        <div className="mt-3 flex items-center gap-1 text-xs">
          <span className={delta.positive ? "font-semibold text-success" : "font-semibold text-danger"}>
            {delta.positive ? "↑" : "↓"} {delta.value}
          </span>
          <span className="text-muted-foreground">vs last period</span>
        </div>
      )}
    </Surface>
  );
}
