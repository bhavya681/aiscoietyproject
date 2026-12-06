"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart, AlertCircle, ArrowLeft, LineChart, PieChart } from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import { apiFetch } from "@/app/lib/api";
import { formatINRFromPaise } from "@/app/lib/money";

type ChartPoint = {
  period: string;
  billed: number;
  collected: number;
  outstanding: number;
  count?: number;
};

type ChartsData = {
  points: ChartPoint[];
  totals: {
    billed: number;
    collected: number;
    outstanding: number;
  };
  positive: number;
  negative: number;
  incoming: number;
  outgoing: number;
};

async function fetchChartsData(): Promise<ChartsData> {
  return apiFetch<ChartsData>("/admin/charts");
}

function formatPeriod(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  const month = Number(match[2]);
  const names = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${names[month - 1]} ${match[1]}`;
}

const BAR_HEIGHT = 26;
const CHART_PADDING = 56;

function BarChartGroup({
  points,
  valueKey,
  label,
  color,
  maxValue,
}: {
  points: ChartPoint[];
  valueKey: "billed" | "collected" | "outstanding";
  label: string;
  color: string;
  maxValue: number;
}) {
  const width = Math.max(320, points.length * 70 + CHART_PADDING);
  const height = points.length * BAR_HEIGHT + 40;

  return (
    <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
        <div>
          <h2 className="text-sm font-medium text-foreground">{label}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Per billing period ({color === "text-emerald-500" ? "collected" : color === "text-destructive" ? "outstanding" : "billed"} amount)
          </p>
        </div>
      </div>
      <div className="mt-4">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block w-full max-h-[400px]">
          <defs>
            <linearGradient id={`grad-${valueKey}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={color === "text-emerald-500" ? "#10b981" : color === "text-destructive" ? "#ef4444" : "#3b82f6"} stopOpacity={0.9} />
              <stop offset="100%" stopColor={color === "text-emerald-500" ? "#10b981" : color === "text-destructive" ? "#ef4444" : "#3b82f6"} stopOpacity={0.5} />
            </linearGradient>
          </defs>
          {points.map((point, index) => {
            const value = Number(point[valueKey] ?? 0);
            const barWidth = maxValue > 0 ? (value / maxValue) * (width - CHART_PADDING - 120) : 0;
            const y = index * BAR_HEIGHT + 16;
            return (
              <g key={point.period} transform={`translate(110, ${y})`}>
                <text x={-6} y={BAR_HEIGHT / 2 + 5} textAnchor="end" fontSize="11" fill="#6b7280">{formatPeriod(point.period)}</text>
                <rect x={0} y={4} width={Math.max(barWidth, 4)} height={14} rx={2} fill={`url(#grad-${valueKey})`} />
                {barWidth > 40 && (
                  <text x={barWidth + 6} y={BAR_HEIGHT / 2 + 5} fontSize="11" fill="#6b7280" fontWeight="600">
                    {formatINRFromPaise(value)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

export default function AdminChartsPage() {
  const [data, setData] = useState<ChartsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const charts = await fetchChartsData();
        if (!cancelled) {
          setData(charts);
          setError("");
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load chart data.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <AppShell>
        <PageHeader eyebrow="Society financial charts" title="Reports & Charts" description="Loading..." />
        <div className="space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/70" />
          ))}
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <PageHeader eyebrow="Society financial charts" title="Reports & Charts" description="Could not load chart data." />
        <div className="rounded-2xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell>
        <PageHeader eyebrow="Society financial charts" title="Reports & Charts" description="No chart data available." />
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-card">
          <p className="text-sm text-muted-foreground">No chart data available.</p>
        </div>
      </AppShell>
    );
  }

  const { points, totals, positive, negative, incoming, outgoing } = data;
            const maxBilled = Math.max(0, ...points.map((p: ChartPoint) => p.billed), totals.billed / (points.length || 1));
            const maxCollected = Math.max(0, ...points.map((p: ChartPoint) => p.collected), totals.collected / (points.length || 1));
            const maxOutstanding = Math.max(0, ...points.map((p: ChartPoint) => p.outstanding), totals.outstanding / (points.length || 1));

  return (
    <AppShell>
      <PageHeader
        eyebrow="Society financial charts"
        title="Reports & Charts"
        description="Incoming, outgoing, positive and negative totals for the active society."
        action={
          <Link
            href="/admin"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            Back to admin
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Incoming" value={formatINRFromPaise(incoming)} tone="default" icon={<BarChart className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Total Outgoing" value={formatINRFromPaise(outgoing)} tone="default" icon={<LineChart className="h-5 w-5 text-indigo-500" />} />
        <StatCard label="Total Positive" value={formatINRFromPaise(positive)} tone="success" icon={<BarChart className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Total Negative" value={formatINRFromPaise(negative)} tone="warning" icon={<PieChart className="h-5 w-5 text-destructive" />} />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <BarChartGroup
          points={points}
          valueKey="billed"
          label="Billed (Incoming)"
          color="text-blue-500"
          maxValue={maxBilled}
        />
        <BarChartGroup
          points={points}
          valueKey="collected"
          label="Collected (Positive)"
          color="text-emerald-500"
          maxValue={maxCollected}
        />
        <BarChartGroup
          points={points}
          valueKey="outstanding"
          label="Outstanding (Negative)"
          color="text-destructive"
          maxValue={maxOutstanding}
        />
      </div>

      {points.length > 0 && (
        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Billing period summary</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Every generated bill for the active society.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3 text-right">Billed</th>
                  <th className="px-5 py-3 text-right">Collected</th>
                  <th className="px-5 py-3 text-right">Outstanding</th>
                  <th className="px-5 py-3 text-right">Bills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-[13px]">
                {points.map((point: ChartPoint) => (
                  <tr key={point.period} className="transition-colors hover:bg-muted/25">
                    <td className="px-5 py-3.5 font-medium text-foreground">{formatPeriod(point.period)}</td>
                    <td className="px-5 py-3.5 text-right font-medium text-foreground tabular-nums">{formatINRFromPaise(point.billed)}</td>
                    <td className="px-5 py-3.5 text-right font-medium text-emerald-500 tabular-nums">{formatINRFromPaise(point.collected)}</td>
                    <td className="px-5 py-3.5 text-right font-medium text-destructive tabular-nums">{formatINRFromPaise(point.outstanding)}</td>
                    <td className="px-5 py-3.5 text-right text-muted-foreground">{/* count not provided by API; show dash */}—</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AppShell>
  );
}

function StatCard({
  label,
  value,
  tone = "default",
  icon,
}: {
  label: string;
  value: string;
  tone?: "default" | "success" | "warning";
  icon: React.ReactNode;
}) {
  const dotClasses = {
    default: "bg-blue-500",
    success: "bg-emerald-500",
    warning: "bg-amber-500",
  }[tone];

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card">
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${dotClasses} text-white`}>
          {icon}
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">{value}</p>
        </div>
      </div>
    </div>
  );
}
