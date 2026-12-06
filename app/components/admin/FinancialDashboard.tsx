"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  TrendingUp,
  DollarSign,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";

import { apiFetch } from "@/app/lib/api";
import { formatINRFromPaise } from "@/app/lib/money";
import { cn } from "@/app/lib/utils";

type FinancialSummary = {
  incoming: {
    total: number;
    bills: number;
    maintenance: number;
    penalties: number;
    interest: number;
  };
  outgoing: {
    total: number;
    waivers: number;
    reversals: number;
    refunds: number;
  };
  net: number;
  monthlyData: Array<{
    month: string;
    incoming: number;
    outgoing: number;
    net: number;
  }>;
};

type ChartDataPoint = {
  name: string;
  incoming: number;
  outgoing: number;
  net: number;
};

export default function FinancialDashboard() {
  const [data, setData] = useState<FinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await apiFetch<FinancialSummary>("/admin/financial-summary");
        if (!cancelled) {
          setData(result);
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Failed to load financial data");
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

  const formatValue = (paise: number) => formatINRFromPaise(paise);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="rounded-2xl border border-border/80 bg-card p-5 shadow-card animate-pulse">
              <div className="h-4 w-1/4 bg-muted rounded mb-2" />
              <div className="h-8 w-3/4 bg-muted rounded" />
              <div className="mt-2 h-3 w-1/2 bg-muted rounded" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card animate-pulse">
          <div className="h-64 bg-muted rounded" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-destructive/20 bg-destructive/[0.06] p-5">
        <p className="text-destructive text-sm">{error}</p>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const chartData: ChartDataPoint[] = data.monthlyData.map((d) => ({
    name: d.month,
    incoming: d.incoming / 100,
    outgoing: d.outgoing / 100,
    net: d.net / 100,
  }));

  const maxValue = Math.max(
    ...chartData.map((d) => Math.max(d.incoming, d.outgoing, Math.abs(d.net))),
    1
  );

  const chartHeight = 280;
  const padding = 40;
  const innerHeight = chartHeight - padding * 2;
  const barWidth = 32;
  const gap = 16;
  const startX = padding + 60;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Financial Overview</h2>
          <p className="text-xs text-muted-foreground">Incoming, outgoing, and net position for the society</p>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Incoming"
          value={formatValue(data.incoming.total)}
          detail={
            <>
              Bills: {formatValue(data.incoming.bills)} · Maintenance: {formatValue(data.incoming.maintenance)}
              <br />
              Penalties: {formatValue(data.incoming.penalties)} · Interest: {formatValue(data.incoming.interest)}
            </>
          }
          icon={<ArrowUp className="h-5 w-5 text-emerald-500" />}
          trend="All collected revenue"
        />
        <StatCard
          label="Total Outgoing"
          value={formatValue(data.outgoing.total)}
          detail={
            <>
              Waivers: {formatValue(data.outgoing.waivers)} · Reversals: {formatValue(data.outgoing.reversals)}
              <br />
              Refunds: {formatValue(data.outgoing.refunds)}
            </>
          }
          icon={<ArrowDown className="h-5 w-5 text-destructive" />}
          trend="All deductions & adjustments"
        />
        <StatCard
          label="Net Position"
          value={formatValue(data.net)}
          detail={data.net >= 0 ? "Surplus" : "Deficit"}
          icon={
            <DollarSign
              className={cn(
                "h-5 w-5",
                data.net >= 0 ? "text-emerald-500" : "text-destructive"
              )}
            />
          }
          trend={data.net >= 0 ? "Positive cash flow" : "Negative cash flow"}
          tone={data.net >= 0 ? "success" : "warning"}
        />
        <StatCard
          label="Collection Rate"
          value={
            data.incoming.bills > 0
              ? `${((data.incoming.bills / (data.incoming.bills + data.incoming.maintenance)) * 100).toFixed(1)}%`
              : "—"
          }
          detail="Bills vs total billed"
          icon={<TrendingUp className="h-5 w-5 text-blue-500" />}
          trend="Efficiency metric"
        />
      </section>

      <section className="rounded-2xl border border-border/80 bg-card shadow-card p-5">
        <h3 className="text-sm font-medium text-foreground mb-4">Monthly Cash Flow (Last 12 Months)</h3>
        <div className="relative h-[320px] w-full">
          <svg viewBox={`0 0 ${chartData.length * (barWidth * 3 + gap) + 140} ${chartHeight}`} className="w-full h-full" role="img" aria-label="Monthly cash flow chart">
            <defs>
              <linearGradient id="incomingGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#059669" stopOpacity="0.6" />
              </linearGradient>
              <linearGradient id="outgoingGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#dc2626" stopOpacity="0.6" />
              </linearGradient>
              <linearGradient id="netPositiveGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.6" />
              </linearGradient>
              <linearGradient id="netNegativeGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#d97706" stopOpacity="0.6" />
              </linearGradient>
            </defs>

            <rect x="0" y="0" width="100%" height="100%" fill="transparent" />

            <line
              x1={padding + 60}
              y1={padding}
              x2={padding + 60}
              y2={chartHeight - padding}
              stroke="currentColor"
              strokeOpacity="0.1"
              strokeWidth="1"
            />
            <line
              x1={padding + 60}
              y1={chartHeight - padding}
              x2={chartData.length * (barWidth * 3 + gap) + padding + 60}
              y2={chartHeight - padding}
              stroke="currentColor"
              strokeOpacity="0.1"
              strokeWidth="1"
            />

            {chartData.map((point, index) => {
              const x = startX + index * (barWidth * 3 + gap);
              const zeroY = chartHeight - padding;
              const incomingHeight = (point.incoming / maxValue) * innerHeight;
              const outgoingHeight = (point.outgoing / maxValue) * innerHeight;
              const netHeight = (Math.abs(point.net) / maxValue) * innerHeight;

              const incomingY = zeroY - incomingHeight;
              const outgoingY = zeroY - outgoingHeight;
              const netY = point.net >= 0 ? zeroY - netHeight : zeroY + netHeight;

              return (
                <g key={point.name} className="chart-bar-group">
                  <rect
                    x={x}
                    y={incomingY}
                    width={barWidth}
                    height={incomingHeight}
                    fill="url(#incomingGradient)"
                    rx={2}
                    className="bar-hover"
                  />
                  <rect
                    x={x + barWidth + 4}
                    y={outgoingY}
                    width={barWidth}
                    height={outgoingHeight}
                    fill="url(#outgoingGradient)"
                    rx={2}
                    className="bar-hover"
                  />
                  <rect
                    x={x + (barWidth + 4) * 2}
                    y={point.net >= 0 ? netY : zeroY}
                    width={barWidth}
                    height={netHeight}
                    fill={point.net >= 0 ? "url(#netPositiveGradient)" : "url(#netNegativeGradient)"}
                    rx={2}
                    className="bar-hover"
                  />

                  <text
                    x={x + (barWidth * 1.5) + 4}
                    y={chartHeight - padding + 20}
                    textAnchor="middle"
                    fontSize="10"
                    fill="currentColor"
                    opacity="0.6"
                    className="text-xs"
                  >
                    {point.name}
                  </text>
                </g>
              );
            })}

            <text
              x={padding + 20}
              y={padding - 10}
              textAnchor="end"
              fontSize="10"
              fill="currentColor"
              opacity="0.5"
              transform={`rotate(-90, ${padding + 20}, ${padding - 10})`}
            >
              Amount (₹ hundreds)
            </text>
          </svg>

          <div className="flex items-center justify-center gap-6 mt-4 flex-wrap">
            <LegendItem color="#10b981" label="Incoming" />
            <LegendItem color="#ef4444" label="Outgoing" />
            <LegendItem color="#3b82f6" label="Net (Positive)" />
            <LegendItem color="#f59e0b" label="Net (Negative)" />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DetailCard
          title="Bills Collected"
          value={formatValue(data.incoming.bills)}
          icon={<DollarSign className="h-5 w-5 text-emerald-500" />}
        />
        <DetailCard
          title="Maintenance Collected"
          value={formatValue(data.incoming.maintenance)}
          icon={<ArrowUp className="h-5 w-5 text-blue-500" />}
        />
        <DetailCard
          title="Penalties Collected"
          value={formatValue(data.incoming.penalties)}
          icon={<ArrowUp className="h-5 w-5 text-amber-500" />}
        />
        <DetailCard
          title="Interest Collected"
          value={formatValue(data.incoming.interest)}
          icon={<ArrowUp className="h-5 w-5 text-indigo-500" />}
        />
        <DetailCard
          title="Waivers Given"
          value={formatValue(data.outgoing.waivers)}
          icon={<ArrowDown className="h-5 w-5 text-destructive" />}
        />
        <DetailCard
          title="Reversals"
          value={formatValue(data.outgoing.reversals)}
          icon={<ArrowDown className="h-5 w-5 text-orange-500" />}
        />
        <DetailCard
          title="Refunds"
          value={formatValue(data.outgoing.refunds)}
          icon={<ArrowDown className="h-5 w-5 text-purple-500" />}
        />
        <DetailCard
          title="Net Cash Flow"
          value={formatValue(data.net)}
          icon={data.net >= 0 ? <ArrowUpRight className="h-5 w-5 text-emerald-500" /> : <ArrowDownLeft className="h-5 w-5 text-destructive" />}
        />
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  detail,
  icon,
  trend,
  tone = "default",
}: {
  label: string;
  value: string;
  detail: React.ReactNode;
  icon: React.ReactNode;
  trend: string;
  tone?: "default" | "success" | "warning";
}) {
  const toneClasses = {
    default: "bg-muted-foreground/10 text-muted-foreground",
    success: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400",
    warning: "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400",
  }[tone];

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-1.5 text-[22px] font-semibold tracking-[-0.03em] text-foreground tabular-nums">{value}</p>
          <p className="mt-1.5 text-[11px] text-muted-foreground">{detail}</p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${toneClasses}`}>
          {icon}
        </div>
      </div>
      <p className="mt-3 text-[10px] text-muted-foreground">{trend}</p>
    </div>
  );
}

function DetailCard({
  title,
  value,
  icon,
}: {
  title: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-card">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-muted">
          {icon}
        </div>
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
      </div>
      <p className="mt-2 text-[18px] font-semibold text-foreground tabular-nums">{value}</p>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="h-2.5 w-2.5 rounded" style={{ backgroundColor: color }} />
      {label}
    </div>
  );
}