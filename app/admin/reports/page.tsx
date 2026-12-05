"use client";

import { useEffect, useState } from "react";
import { Download, AlertTriangle, TrendingUp, CreditCard, DollarSign } from "lucide-react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate, type ProfileResponse, type MembershipRole } from "@/app/lib/types";

type MemberOption = {
  _id: string;
  name: string;
  email: string;
  flat?: string;
  role: MembershipRole;
};

type Bill = {
  _id: string;
  billNumber: string;
  billingPeriod: string;
  flat: string;
  dueDate: string | null;
  principalPaise: number;
  paidPrincipalPaise: number;
  outstandingPrincipalPaise: number;
  interestPaise: number;
  paidInterestPaise: number;
  waivedInterestPaise: number;
  penaltyPaise: number;
  paidPenaltyPaise: number;
  waivedPenaltyPaise: number;
  totalPayablePaise: number;
  outstandingPaise: number;
  status: string;
  paymentStatus: string;
};

type CollectionReport = {
  totalBilledPaise: number;
  totalCollectedPaise: number;
  totalOutstandingPaise: number;
  collectionRate: number;
};

type AgingBucket = {
  bucket: string;
  count: number;
  amountPaise: number;
};

type MemberOutstanding = {
  _id: string;
  name: string;
  email: string;
  flat: string;
  totalOutstandingPaise: number;
  overdueCount: number;
  oldestDueDate: string | null;
};

async function fetchCollectionReport(): Promise<CollectionReport> {
  const data = await apiFetch<{ report: CollectionReport }>(`/api/admin/reports/collection`);
  return data.report;
}

async function fetchAgingReport(): Promise<AgingBucket[]> {
  const data = await apiFetch<{ buckets: AgingBucket[] }>(`/api/admin/reports/aging`);
  return data.buckets;
}

async function fetchMemberOutstanding(): Promise<MemberOutstanding[]> {
  const data = await apiFetch<{ members: MemberOutstanding[] }>(`/api/admin/reports/member-outstanding`);
  return data.members;
}

async function fetchMembers(): Promise<MemberOption[]> {
  const data = await apiFetch<{ members: MemberOption[]; inviteCode: string }>(`/admin/users`);
  return data.members;
}

function billVariant(status: string) {
  if (status === "paid") return "success" as const;
  if (status === "cancelled" || status === "overdue") return "danger" as const;
  if (status === "partially_paid") return "warning" as const;
  return "info" as const;
}

function formatPercent(value: number) {
  return `${value.toFixed(2)}%`;
}

function downloadCSV(filename: string, headers: string[], rows: string[][]) {
  const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function AdminReportsPage() {
  const [access, setAccess] = useState<"loading" | "allowed" | "denied">("loading");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [collectionReport, setCollectionReport] = useState<CollectionReport | null>(null);
  const [agingReport, setAgingReport] = useState<AgingBucket[]>([]);
  const [memberOutstanding, setMemberOutstanding] = useState<MemberOutstanding[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [societyId, setSocietyId] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function checkAccess() {
      try {
        const data = await apiFetch<ProfileResponse>("/users/profile");
        const role = data.profile.activeSociety?.role;
        const societyIdFromProfile = data.profile.activeSociety?._id;

        if (!cancelled) {
          if (role === "owner" || role === "admin") {
            setAccess("allowed");
            if (societyIdFromProfile) setSocietyId(societyIdFromProfile);
          } else {
            setAccess("denied");
          }
        }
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
        const [collection, aging, membersOutstanding, membersData] = await Promise.all([
          fetchCollectionReport(),
          fetchAgingReport(),
          fetchMemberOutstanding(),
          fetchMembers(),
        ]);

        if (cancelled) return;

        setCollectionReport(collection);
        setAgingReport(aging);
        setMemberOutstanding(membersOutstanding);
        setMembers(membersData);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load reports.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadReports();
    return () => { cancelled = true; };
  }, [access, societyId]);

  function handleExportCollection() {
    if (!collectionReport) return;
    const rows = [
      ["Total Billed", formatINRFromPaise(collectionReport.totalBilledPaise)],
      ["Total Collected", formatINRFromPaise(collectionReport.totalCollectedPaise)],
      ["Total Outstanding", formatINRFromPaise(collectionReport.totalOutstandingPaise)],
      ["Collection Rate", formatPercent(collectionReport.collectionRate)],
    ];
    downloadCSV("collection-report.csv", ["Metric", "Value"], rows);
    setNotice("Collection report exported.");
  }

  function handleExportAging() {
    if (!agingReport.length) return;
    const rows = agingReport.map(b => [b.bucket, String(b.count), formatINRFromPaise(b.amountPaise)]);
    downloadCSV("aging-report.csv", ["Aging Bucket", "Count", "Amount"], rows);
    setNotice("Aging report exported.");
  }

  function handleExportMemberOutstanding() {
    if (!memberOutstanding.length) return;
    const rows = memberOutstanding.map(m => [
      m.name,
      m.email,
      m.flat || "—",
      formatINRFromPaise(m.totalOutstandingPaise),
      String(m.overdueCount),
      m.oldestDueDate ? formatDate(m.oldestDueDate) : "—",
    ]);
    downloadCSV("member-outstanding-report.csv", ["Name", "Email", "Flat", "Total Outstanding", "Overdue Count", "Oldest Due Date"], rows);
    setNotice("Member outstanding report exported.");
  }

  if (access === "loading") {
    return (
      <AppShell>
        <PageHeader
          eyebrow="Financial reports"
          title="Reports"
          description="Loading..."
        />
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/70" />
          ))}
        </div>
      </AppShell>
    );
  }

  if (access === "denied") {
    return (
      <AppShell>
        <PageHeader
          eyebrow="Financial reports"
          title="Reports"
          description="Only society owners and admins can access financial reports."
        />
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-card">
          <p className="text-sm text-foreground">You do not have access to this panel.</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="w-full space-y-6 lg:space-y-8">
        <PageHeader
          eyebrow="Financial reports"
          title="Reports"
          description="Collection efficiency, aging analysis, and member-wise outstanding summaries."
          action={
            <div className="flex items-center gap-2">
              {collectionReport && (
                <button
                  type="button"
                  onClick={handleExportCollection}
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Collection
                </button>
              )}
              {agingReport.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportAging}
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Aging
                </button>
              )}
              {memberOutstanding.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportMemberOutstanding}
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Members
                </button>
              )}
            </div>
          }
        />

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">
            <TrendingUp className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {collectionReport && (
            <>
              <StatCard
                label="Total Billed"
                value={formatINRFromPaise(collectionReport.totalBilledPaise)}
                icon={<DollarSign className="h-5 w-5 text-blue-500" />}
              />
              <StatCard
                label="Total Collected"
                value={formatINRFromPaise(collectionReport.totalCollectedPaise)}
                tone="success"
                icon={<DollarSign className="h-5 w-5 text-emerald-500" />}
              />
              <StatCard
                label="Total Outstanding"
                value={formatINRFromPaise(collectionReport.totalOutstandingPaise)}
                tone="warning"
                icon={<DollarSign className="h-5 w-5 text-destructive" />}
              />
              <StatCard
                label="Collection Rate"
                value={formatPercent(collectionReport.collectionRate)}
                icon={<TrendingUp className="h-5 w-5 text-emerald-500" />}
              />
            </>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-border/80 bg-card shadow-card">
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-medium text-foreground">Collection Efficiency</h2>
              </div>
              {collectionReport && (
                <button
                  type="button"
                  onClick={handleExportCollection}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              )}
            </div>
            <div className="p-5 space-y-4">
              {collectionReport ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                    <p className="text-[11px] text-muted-foreground">Total Billed</p>
                    <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">{formatINRFromPaise(collectionReport.totalBilledPaise)}</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                    <p className="text-[11px] text-muted-foreground">Total Collected</p>
                    <p className="mt-1 text-lg font-semibold text-emerald-500 tabular-nums">{formatINRFromPaise(collectionReport.totalCollectedPaise)}</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                    <p className="text-[11px] text-muted-foreground">Total Outstanding</p>
                    <p className="mt-1 text-lg font-semibold text-destructive tabular-nums">{formatINRFromPaise(collectionReport.totalOutstandingPaise)}</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                    <p className="text-[11px] text-muted-foreground">Collection Rate</p>
                    <p className="mt-1 text-lg font-semibold text-emerald-500 tabular-nums">{formatPercent(collectionReport.collectionRate)}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">No data available</p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card shadow-card">
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-medium text-foreground">Aging Analysis</h2>
              </div>
              {agingReport.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportAging}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              )}
            </div>
            <div className="p-5">
              {agingReport.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                        <th className="px-5 py-3">Aging Bucket</th>
                        <th className="px-5 py-3 text-right">Count</th>
                        <th className="px-5 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 text-[13px]">
                      {agingReport.map((bucket, idx) => (
                        <tr key={idx} className="transition-colors hover:bg-muted/25">
                          <td className="px-5 py-3.5 font-medium text-foreground">{bucket.bucket}</td>
                          <td className="px-5 py-3.5 text-right text-muted-foreground">{bucket.count}</td>
                          <td className="px-5 py-3.5 text-right font-medium text-foreground tabular-nums">{formatINRFromPaise(bucket.amountPaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">No aging data available</p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-2">
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-medium text-foreground">Member Outstanding</h2>
              </div>
              {memberOutstanding.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportMemberOutstanding}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              )}
            </div>
            <div className="p-5">
              {memberOutstanding.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                        <th className="px-5 py-3">Member</th>
                        <th className="px-5 py-3">Flat</th>
                        <th className="px-5 py-3 text-right">Total Outstanding</th>
                        <th className="px-5 py-3 text-right">Overdue Bills</th>
                        <th className="px-5 py-3">Oldest Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 text-[13px]">
                      {memberOutstanding.map((member, idx) => (
                        <tr key={idx} className="transition-colors hover:bg-muted/25">
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-foreground">{member.name}</p>
                            <p className="text-[11px] text-muted-foreground">{member.email}</p>
                          </td>
                          <td className="px-5 py-3.5 text-muted-foreground">{member.flat || "—"}</td>
                          <td className="px-5 py-3.5 text-right font-medium text-foreground tabular-nums">{formatINRFromPaise(member.totalOutstandingPaise)}</td>
                          <td className="px-5 py-3.5 text-right">
                            {member.overdueCount > 0 ? (
                              <StatusBadge variant="danger" size="sm">{member.overdueCount}</StatusBadge>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-muted-foreground">{member.oldestDueDate ? formatDate(member.oldestDueDate) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">No member outstanding data available</p>
              )}
            </div>
          </section>
        </div>
      </div>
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
    default: "bg-muted-foreground/40",
    success: "bg-emerald",
    warning: "bg-amber",
  }[tone];

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card">
      <div className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 rounded-full ${dotClasses}`} />
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
      </div>
      <p className="mt-2.5 text-[23px] font-semibold tracking-[-0.03em] text-foreground tabular-nums">{value}</p>
    </div>
  );
}