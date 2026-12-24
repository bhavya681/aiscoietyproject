"use client";

import { useEffect, useState } from "react";
import { Download, AlertTriangle, TrendingUp, CreditCard, DollarSign } from "lucide-react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { formatINRFromPaise } from "@/app/lib/money";
import { canViewSocietyFinancials, formatDate, type ProfileResponse } from "@/app/lib/types";

type CollectionReport = {
  totalBilledPaise: number;
  totalCollectedPaise: number;
  totalOutstandingPaise: number;
  collectionRate: number;
};

type AgingBucket = { bucket: string; count: number; amountPaise: number };
type MemberOutstanding = {
  _id: string;
  name: string;
  email: string;
  flat: string;
  totalOutstandingPaise: number;
  overdueCount: number;
  oldestDueDate: string | null;
};

type Tab = "reports" | "charts";
type ChartPoint = { period: string; billed: number; collected: number; outstanding: number; count?: number };
type ChartsData = {
  points: ChartPoint[];
  totals: { billed: number; collected: number; outstanding: number };
  positive: number;
  negative: number;
  incoming: number;
  outgoing: number;
};

function formatPercent(value: number) {
  return `${value.toFixed(2)}%`;
}

function downloadCSV(filename: string, headers: string[], rows: string[][]) {
  const csv = [headers.join(","), ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function formatPeriod(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  const month = Number(match[2]);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[month - 1] || match[2]} ${match[1]}`;
}

async function fetchCollectionReport(): Promise<CollectionReport> {
  return apiFetch<CollectionReport>(`/admin/reports/collection`);
}
async function fetchAgingReport(): Promise<AgingBucket[]> {
  const data = await apiFetch<{ buckets: AgingBucket[] }>(`/admin/reports/aging`);
  return data.buckets ?? [];
}
async function fetchMemberOutstanding(): Promise<MemberOutstanding[]> {
  const data = await apiFetch<{ members: MemberOutstanding[] }>(`/admin/reports/member-outstanding`);
  return data.members ?? [];
}
async function fetchChartsData(): Promise<ChartsData> {
  return apiFetch<ChartsData>("/admin/charts");
}

export default function AdminReportsPage() {
  const [access, setAccess] = useState<"loading" | "allowed" | "denied">("loading");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "reports";
    const value = new URLSearchParams(window.location.search).get("tab");
    return value === "charts" ? "charts" : "reports";
  });

  const [collectionReport, setCollectionReport] = useState<CollectionReport | null>(null);
  const [agingReport, setAgingReport] = useState<AgingBucket[]>([]);
  const [memberOutstanding, setMemberOutstanding] = useState<MemberOutstanding[]>([]);
  const [charts, setCharts] = useState<ChartsData | null>(null);
  const [chartsLoading, setChartsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function checkAccess() {
      try {
        const data = await apiFetch<ProfileResponse>("/users/profile");
        const role = data.profile.activeSociety?.role;
        if (!cancelled) setAccess(canViewSocietyFinancials(role) ? "allowed" : "denied");
      } catch {
        if (!cancelled) setAccess("denied");
      }
    }
    checkAccess();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (access !== "allowed") return;
    let cancelled = false;
    async function loadReports() {
      setLoading(true);
      setError("");
      try {
        const [collection, aging, outstanding] = await Promise.all([
          fetchCollectionReport(),
          fetchAgingReport(),
          fetchMemberOutstanding(),
        ]);
        if (cancelled) return;
        setCollectionReport(collection);
        setAgingReport(aging);
        setMemberOutstanding(outstanding);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load reports.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadReports();
    return () => { cancelled = true; };
  }, [access]);

  useEffect(() => {
    if (access !== "allowed" || tab !== "charts" || charts || chartsLoading) return;
    let cancelled = false;
    async function loadCharts() {
      setChartsLoading(true);
      try {
        const data = await fetchChartsData();
        if (!cancelled) setCharts(data);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load chart data.");
      } finally {
        if (!cancelled) setChartsLoading(false);
      }
    }
    loadCharts();
    return () => { cancelled = true; };
  }, [access, tab, charts, chartsLoading]);

  function handleExportCollection() {
    if (!collectionReport) return;
    downloadCSV("collection-report.csv", ["Metric", "Value"], [
      ["Total Billed", formatINRFromPaise(collectionReport.totalBilledPaise)],
      ["Total Collected", formatINRFromPaise(collectionReport.totalCollectedPaise)],
      ["Total Outstanding", formatINRFromPaise(collectionReport.totalOutstandingPaise)],
      ["Collection Rate", formatPercent(collectionReport.collectionRate)],
    ]);
    setNotice("Collection report exported.");
  }
  function handleExportAging() {
    if (!agingReport.length) return;
    downloadCSV("aging-report.csv", ["Aging Bucket", "Count", "Amount"], agingReport.map((b) => [b.bucket, String(b.count), formatINRFromPaise(b.amountPaise)]));
    setNotice("Aging report exported.");
  }
  function handleExportMemberOutstanding() {
    if (!memberOutstanding.length) return;
    downloadCSV("member-outstanding-report.csv", ["Name", "Email", "Flat", "Total Outstanding", "Overdue Count", "Oldest Due Date"], memberOutstanding.map((m) => [m.name, m.email, m.flat || "-", formatINRFromPaise(m.totalOutstandingPaise), String(m.overdueCount), m.oldestDueDate ? formatDate(m.oldestDueDate) : "-"]));
    setNotice("Member outstanding report exported.");
  }

  if (access === "loading" || (access === "allowed" && loading)) {
    return (
      <AppShell>
        <PageHeader eyebrow="Financial reports" title="Reports & Charts" description="Loading..." />
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/70" />)}</div>
      </AppShell>
    );
  }
  if (access === "denied") {
    return (
      <AppShell>
        <PageHeader eyebrow="Financial reports" title="Reports & Charts" description="Only society owners and admins can access financial reports." />
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-card"><p className="text-sm text-foreground">You do not have access to this panel.</p></div>
      </AppShell>
    );
  }

  const chartPoints = charts?.points ?? [];
  const maxBilled = Math.max(0, ...chartPoints.map((p) => p.billed), (charts?.totals.billed ?? 0) / (chartPoints.length || 1));
  const maxCollected = Math.max(0, ...chartPoints.map((p) => p.collected), (charts?.totals.collected ?? 0) / (chartPoints.length || 1));
  const maxOutstanding = Math.max(0, ...chartPoints.map((p) => p.outstanding), (charts?.totals.outstanding ?? 0) / (chartPoints.length || 1));

  return (
    <AppShell>
      <div className="w-full space-y-6 lg:space-y-8">
        <PageHeader
          eyebrow="Financial reports"
          title="Reports & Charts"
          description="Collection efficiency, aging analysis, member dues, and period-wise financial charts in one place."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {tab === "reports" && collectionReport && (
                <button type="button" onClick={handleExportCollection} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-3 sm:px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
                  <Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Export </span>Collection
                </button>
              )}
              {tab === "reports" && agingReport.length > 0 && (
                <button type="button" onClick={handleExportAging} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-3 sm:px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
                  <Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Export </span>Aging
                </button>
              )}
              {tab === "reports" && memberOutstanding.length > 0 && (
                <button type="button" onClick={handleExportMemberOutstanding} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-3 sm:px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
                  <Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Export </span>Members
                </button>
              )}
            </div>
          }
        />

        <div className="inline-flex w-full rounded-xl border border-border/80 bg-muted/30 p-1 sm:w-auto">
          {([
            { key: "reports", label: "Reports" },
            { key: "charts", label: "Charts" },
          ] as const).map((item) => (
            <button key={item.key} type="button" onClick={() => setTab(item.key)} className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors sm:flex-none ${tab === item.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              {item.label}
            </button>
          ))}
        </div>

        {error && <div className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}
        {notice && tab === "reports" && <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.07] px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400"><TrendingUp className="mt-0.5 h-4 w-4 shrink-0" /><span>{notice}</span></div>}

        {tab === "reports" && (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {collectionReport && (
                <>
                  <StatCard label="Total Billed" value={formatINRFromPaise(collectionReport.totalBilledPaise)} icon={<DollarSign className="h-5 w-5 text-blue-500" />} />
                  <StatCard label="Total Collected" value={formatINRFromPaise(collectionReport.totalCollectedPaise)} icon={<TrendingUp className="h-5 w-5 text-emerald-500" />} />
                  <StatCard label="Total Outstanding" value={formatINRFromPaise(collectionReport.totalOutstandingPaise)} icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
                  <StatCard label="Collection Rate" value={formatPercent(collectionReport.collectionRate)} icon={<CreditCard className="h-5 w-5 text-violet-500" />} />
                </>
              )}
            </section>

            <div className="grid gap-5 xl:grid-cols-2">
              <section className="rounded-2xl border border-border/80 bg-card shadow-card">
                <div className="border-b border-border/70 px-5 py-4">
                  <h2 className="text-sm font-medium text-foreground">Aging Analysis</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">Outstanding amounts by overdue period.</p>
                </div>
                <div className="overflow-x-auto">
                  {agingReport.length === 0 ? <div className="px-5 py-8 text-sm text-muted-foreground">No aging data available.</div> : (
                    <table className="w-full min-w-[320px] text-left">
                      <thead><tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground"><th className="px-5 py-3">Bucket</th><th className="px-5 py-3 text-right">Count</th><th className="px-5 py-3 text-right">Amount</th></tr></thead>
                      <tbody className="divide-y divide-border/60 text-[13px]">
                        {agingReport.map((bucket) => (
                          <tr key={bucket.bucket} className="transition-colors hover:bg-muted/25">
                            <td className="px-5 py-3.5 font-medium text-foreground">{bucket.bucket}</td>
                            <td className="px-5 py-3.5 text-right text-muted-foreground tabular-nums">{bucket.count}</td>
                            <td className="px-5 py-3.5 text-right font-medium text-foreground tabular-nums">{formatINRFromPaise(bucket.amountPaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-border/80 bg-card shadow-card">
                <div className="border-b border-border/70 px-5 py-4">
                  <h2 className="text-sm font-medium text-foreground">Collection Summary</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">Billed vs collected for the active society.</p>
                </div>
                <div className="space-y-4 px-5 py-5">
                  {collectionReport ? (
                    <>
                      <MeterRow label="Collected" value={collectionReport.totalCollectedPaise} max={Math.max(collectionReport.totalBilledPaise, 1)} color="bg-emerald-500" />
                      <MeterRow label="Outstanding" value={collectionReport.totalOutstandingPaise} max={Math.max(collectionReport.totalBilledPaise, 1)} color="bg-amber-500" />
                      <div className="rounded-xl bg-muted/30 px-4 py-3 text-sm"><div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Collection rate</span><span className="font-semibold text-foreground">{formatPercent(collectionReport.collectionRate)}</span></div></div>
                    </>
                  ) : <p className="text-sm text-muted-foreground">No collection data available.</p>}
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-border/80 bg-card shadow-card">
              <div className="border-b border-border/70 px-5 py-4">
                <h2 className="text-sm font-medium text-foreground">Member-wise Outstanding</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Members with pending dues, sorted by amount.</p>
              </div>
              <div className="overflow-x-auto">
                {memberOutstanding.length === 0 ? <div className="px-5 py-8 text-sm text-muted-foreground">No outstanding dues. All members are up to date.</div> : (
                  <table className="w-full min-w-[720px] text-left">
                    <thead><tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground"><th className="px-5 py-3">Name</th><th className="px-5 py-3">Flat</th><th className="px-5 py-3 text-right">Outstanding</th><th className="px-5 py-3 text-right">Overdue</th><th className="px-5 py-3">Oldest Due</th></tr></thead>
                    <tbody className="divide-y divide-border/60 text-[13px]">
                      {memberOutstanding.map((member) => (
                        <tr key={member._id} className="transition-colors hover:bg-muted/25">
                          <td className="px-5 py-3.5"><p className="font-medium text-foreground">{member.name}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{member.email}</p></td>
                          <td className="px-5 py-3.5 text-muted-foreground">{member.flat || ""}</td>
                          <td className="px-5 py-3.5 text-right font-medium text-foreground tabular-nums">{formatINRFromPaise(member.totalOutstandingPaise)}</td>
                          <td className="px-5 py-3.5 text-right">{member.overdueCount > 0 ? <StatusBadge variant="danger">{member.overdueCount} overdue</StatusBadge> : <span className="text-muted-foreground"></span>}</td>
                          <td className="px-5 py-3.5 text-muted-foreground">{member.oldestDueDate ? formatDate(member.oldestDueDate) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </>
        )}

        {tab === "charts" && (
          <>
            {chartsLoading && !charts ? (
              <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/70" />)}</div>
            ) : charts ? (
              <>
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard label="Total Incoming" value={formatINRFromPaise(charts.incoming)} icon={<DollarSign className="h-5 w-5 text-blue-500" />} />
                  <StatCard label="Total Outgoing" value={formatINRFromPaise(charts.outgoing)} icon={<TrendingUp className="h-5 w-5 text-indigo-500" />} />
                  <StatCard label="Total Positive" value={formatINRFromPaise(charts.positive)} icon={<TrendingUp className="h-5 w-5 text-emerald-500" />} />
                  <StatCard label="Total Negative" value={formatINRFromPaise(charts.negative)} icon={<AlertTriangle className="h-5 w-5 text-red-500" />} />
                </section>

                <div className="grid gap-5 xl:grid-cols-2">
                  <ChartBars title="Billed (Incoming)" subtitle="Amount billed per period" points={chartPoints} valueKey="billed" color="#3b82f6" maxValue={maxBilled} />
                  <ChartBars title="Collected (Positive)" subtitle="Amount collected per period" points={chartPoints} valueKey="collected" color="#10b981" maxValue={maxCollected} />
                  <ChartBars title="Outstanding (Negative)" subtitle="Outstanding amount per period" points={chartPoints} valueKey="outstanding" color="#ef4444" maxValue={maxOutstanding} />
                  <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
                    <div className="border-b border-border/70 pb-4">
                      <h2 className="text-sm font-medium text-foreground">Totals</h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">Overall society totals across periods.</p>
                    </div>
                    <div className="mt-4 space-y-4">
                      <MeterRow label="Billed" value={charts.totals.billed} max={Math.max(charts.totals.billed, 1)} color="bg-blue-500" />
                      <MeterRow label="Collected" value={charts.totals.collected} max={Math.max(charts.totals.billed, 1)} color="bg-emerald-500" />
                      <MeterRow label="Outstanding" value={charts.totals.outstanding} max={Math.max(charts.totals.billed, 1)} color="bg-red-500" />
                    </div>
                  </section>
                </div>

                <section className="rounded-2xl border border-border/80 bg-card shadow-card">
                  <div className="border-b border-border/70 px-5 py-4">
                    <h2 className="text-sm font-medium text-foreground">Billing Period Summary</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">Period-wise billed, collected, and outstanding amounts.</p>
                  </div>
                  <div className="overflow-x-auto">
                    {chartPoints.length === 0 ? <div className="px-5 py-8 text-sm text-muted-foreground">No chart data available.</div> : (
                      <table className="w-full min-w-[640px] text-left">
                        <thead><tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground"><th className="px-5 py-3">Period</th><th className="px-5 py-3 text-right">Billed</th><th className="px-5 py-3 text-right">Collected</th><th className="px-5 py-3 text-right">Outstanding</th><th className="px-5 py-3 text-right">Bills</th></tr></thead>
                        <tbody className="divide-y divide-border/60 text-[13px]">
                          {chartPoints.map((point) => (
                            <tr key={point.period} className="transition-colors hover:bg-muted/25">
                              <td className="px-5 py-3.5 font-medium text-foreground">{formatPeriod(point.period)}</td>
                              <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{formatINRFromPaise(point.billed)}</td>
                              <td className="px-5 py-3.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{formatINRFromPaise(point.collected)}</td>
                              <td className="px-5 py-3.5 text-right tabular-nums text-red-600 dark:text-red-400">{formatINRFromPaise(point.outstanding)}</td>
                              <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">{point.count ?? ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              </>
            ) : <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-card text-sm text-muted-foreground">No chart data available.</div>}
          </>
        )}
      </div>
    </AppShell>
  );
}

function StatCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{value}</p>
        </div>
        <div className="rounded-xl bg-muted/40 p-2.5 shrink-0">{icon}</div>
      </div>
    </div>
  );
}

function MeterRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-foreground tabular-nums">{formatINRFromPaise(value)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ChartBars({ title, subtitle, points, valueKey, color, maxValue }: { title: string; subtitle: string; points: ChartPoint[]; valueKey: "billed" | "collected" | "outstanding"; color: string; maxValue: number; }) {
  const width = Math.max(320, points.length * 56 + 120);
  const rowH = 28;
  const height = Math.max(120, points.length * rowH + 24);
  return (
    <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
      <div className="border-b border-border/70 pb-4">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="mt-4 overflow-x-auto">
        {points.length === 0 ? <p className="text-sm text-muted-foreground">No period data.</p> : (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block min-w-full">
            {points.map((point, index) => {
              const value = Number(point[valueKey] ?? 0);
              const barWidth = maxValue > 0 ? (value / maxValue) * (width - 180) : 0;
              const y = index * rowH + 8;
              return (
                <g key={point.period} transform={`translate(90, ${y})`}>
                  <text x={-8} y={14} textAnchor="end" fontSize="11" fill="currentColor" className="fill-muted-foreground">{formatPeriod(point.period)}</text>
                  <rect x={0} y={2} width={Math.max(barWidth, value > 0 ? 4 : 0)} height={14} rx={4} fill={color} opacity="0.85" />
                  <text x={Math.max(barWidth, 0) + 8} y={14} fontSize="10" fill="currentColor" className="fill-muted-foreground">{formatINRFromPaise(value)}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </section>
  );
}
