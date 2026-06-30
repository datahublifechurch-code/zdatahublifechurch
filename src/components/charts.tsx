"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import type { TimeSeriesPoint } from "@/lib/types";

/** Minimal recharts tooltip payload shape (avoids pulling recharts internals). */
interface TooltipEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
  fill?: string;
}
interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
}

const PIE_COLORS = ["#5b54e0", "#8b5cf6", "#06b6d4", "#16a34a", "#d97706", "#dc2626", "#64748b"];

function useChartTheme() {
  // Read CSS variables so charts match the active light/dark theme.
  const [colors, setColors] = React.useState({ grid: "#e4e8f0", text: "#62677a" });
  React.useEffect(() => {
    const read = () => {
      const s = getComputedStyle(document.documentElement);
      setColors({
        grid: s.getPropertyValue("--border").trim() || "#e4e8f0",
        text: s.getPropertyValue("--muted-foreground").trim() || "#62677a",
      });
    };
    read();
    // Re-read when the dark class toggles.
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return colors;
}

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
      {label != null && <div className="mb-1 font-medium text-foreground">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.fill }} />
          <span className="font-semibold text-foreground">{p.value}</span>
          <span>{p.name}</span>
        </div>
      ))}
    </div>
  );
}

export function TrendArea({ data, height = 260 }: { data: TimeSeriesPoint[]; height?: number }) {
  const { grid, text } = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="grad-attendance" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5b54e0" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#5b54e0" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
        <XAxis
          dataKey="label"
          stroke={text}
          fontSize={11}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis stroke={text} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
        <Tooltip content={<ChartTooltip />} />
        <Area type="monotone" dataKey="value" name="Attendees" stroke="#5b54e0" strokeWidth={2.5} fill="url(#grad-attendance)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function GrowthArea({ data, height = 260 }: { data: TimeSeriesPoint[]; height?: number }) {
  const { grid, text } = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="grad-growth" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16a34a" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#16a34a" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
        <XAxis
          dataKey="label"
          stroke={text}
          fontSize={11}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis stroke={text} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
        <Tooltip content={<ChartTooltip />} />
        <Area type="monotone" dataKey="value" name="Members" stroke="#16a34a" strokeWidth={2.5} fill="url(#grad-growth)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function StatusPie({ data, height = 260 }: { data: { status: string; count: number }[]; height?: number }) {
  const { text } = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          dataKey="count"
          nameKey="status"
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={95}
          paddingAngle={2}
          stroke="none"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip content={<ChartTooltip />} />
        <YAxis hide />
        <XAxis dataKey="status" stroke={text} hide />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function CampusBars({
  data,
  height = 280,
}: {
  data: { church_name: string; member_count: number }[];
  height?: number;
}) {
  const { grid, text } = useChartTheme();
  const top = data.slice(0, 10);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={top} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={grid} horizontal={false} />
        <XAxis type="number" stroke={text} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
        <YAxis
          type="category"
          dataKey="church_name"
          stroke={text}
          fontSize={11}
          tickLine={false}
          axisLine={false}
          width={120}
        />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(91,84,224,0.06)" }} />
        <Bar dataKey="member_count" name="Members" fill="#5b54e0" radius={[0, 6, 6, 0]} barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}
