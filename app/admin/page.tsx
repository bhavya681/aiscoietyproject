"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  BarChart2,
  CheckCircle2,
  FileText,
  LayoutGrid,
  RefreshCw,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import AppShell from "@/app/components/layout/AppShell";
import AuditLogPanel from "@/app/components/admin/AuditLogPanel";
import BillingPanel from "@/app/components/admin/BillingPanel";
import NotificationPanel from "@/app/components/admin/NotificationPanel";
import PageHeader from "@/app/components/ui/PageHeader";
import BackButton from "@/app/components/ui/BackButton";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { canUseSocietyWorkspace, formatDate, type MembershipRole } from "@/app/lib/types";
import { formatINRFromPaise } from "@/app/lib/money";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value || 0);
}

function statusVariant(status: "pending" | "paid" | "overdue") {
  if (status === "paid") return "success" as const;
  if (status === "overdue") return "danger" as const;
  return "warning" as const;
}

interface AdminMember {
  _id: string;
  name: string;
  email: string;
  phone: string;
  flat: string;
  role: MembershipRole;
  joinedAt: string;
}
interface LookupUser {
  _id: string;
  name: string;
  email: string;
  phone: string;
  alreadyMember: boolean;
}
interface PopulatedMaintenance {
  _id: string;
  amount: number;
  pendingAmount: number;
  dueDate: string;
  status: "pending" | "paid" | "overdue";
  userId: { _id: string; name: string; email: string } | null;
}
interface MaintenanceResponse {
  maintenance: PopulatedMaintenance[];
}
interface PricingPlanOption {
  _id: string;
  name: string;
  status: "draft" | "active" | "inactive";
  currentVersionNumber?: number;
}
interface ProfileResponse {
  profile: { activeSociety: { role: MembershipRole } | null };
}
interface MembersResponse {
  members: AdminMember[];
  inviteCode?: string;
}
interface AdminSummary {
  members: number;
  bills: { total: number; open: number; overdue: number; billedPaise: number; collectedPaise: number; outstandingPaise: number };
  maintenance: { total: number; open: number; overdue: number; billedPaise: number; collectedPaise: number; outstandingPaise: number };
}
interface AdminSummaryResponse {
  summary: AdminSummary;
}
interface AdminSummaryResponse {
  summary: AdminSummary;
}

interface ChartPoint {
  period: string;
  billed: number;
  collected: number;
  outstanding: number;
  count?: number;
}

interface ChartsData {
  points: ChartPoint[];
  totals: { billed: number; collected: number; outstanding: number };
  positive: number;
  negative: number;
  incoming: number;
  outgoing: number;
}

interface CollectionReport {
  totalBilledPaise: number;
  totalCollectedPaise: number;
  totalOutstandingPaise: number;
  collectionRate: number;
}

interface MemberOutstanding {
  _id: string;
  name: string;
  email?: string;
  flat: string;
  totalOutstandingPaise: number;
  overdueCount?: number;
  oldestDueDate?: string | null;
}

interface AgingBucket {
  bucket: string;
  amountPaise: number;
  count: number;
}

type TabKey =
  | "overview"
  | "members"
  | "maintenance"
  | "bills"
  | "reports"
  | "charts"
  | "logs";

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "overview", label: "Overview", icon: LayoutGrid },
  { key: "members", label: "Members", icon: Users },
  { key: "maintenance", label: "Maintenance", icon: FileText },
  { key: "bills", label: "Bills", icon: TrendingUp },
  { key: "reports", label: "Reports", icon: FileText },
  { key: "charts", label: "Charts", icon: BarChart2 },
  { key: "logs", label: "Audit & Notifications", icon: Bell },
];

const INPUT_CLASS =
  "h-10 w-full rounded-[10px] border border-input bg-card px-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/15";

async function fetchAdminData() {
  const [membersData, maintenanceData, summaryData] = await Promise.all([
    apiFetch<MembersResponse>("/societies/members").catch(() => ({ members: [], inviteCode: "" })),
    apiFetch<MaintenanceResponse>("/maintenance?all=true").catch(() => ({ maintenance: [] })),
    apiFetch<AdminSummaryResponse>("/admin/summary").catch(() => ({ summary: { members: 0, bills: { total: 0, open: 0, overdue: 0, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0 }, maintenance: { total: 0, open: 0, overdue: 0, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0 } } })),
  ]);

  return {
    members: membersData.members,
    inviteCode: membersData.inviteCode ?? "",
    maintenance: maintenanceData.maintenance,
    summary: summaryData.summary,
  };
}

async function fetchAdminCharts(): Promise<ChartsData | null> {
  try {
    return await apiFetch<ChartsData>("/admin/charts");
  } catch {
    return null;
  }
}

async function fetchAdminReports(): Promise<{
  collection: CollectionReport | null;
  memberOutstanding: MemberOutstanding[];
  aging: AgingBucket[];
}> {
  const [collectionRes, memberOutstandingRes, agingRes] = await Promise.all([
    apiFetch<{ success?: boolean; totalBilledPaise?: number; totalCollectedPaise?: number; totalOutstandingPaise?: number; collectionRate?: number }>("/admin/reports/collection").catch(() => null),
    apiFetch<{ members?: MemberOutstanding[] }>("/admin/reports/member-outstanding").catch(() => null),
    apiFetch<{ buckets?: AgingBucket[] }>("/admin/reports/aging").catch(() => null),
  ]);

  const collection = collectionRes
    ? {
        totalBilledPaise: Number(collectionRes.totalBilledPaise ?? 0),
        totalCollectedPaise: Number(collectionRes.totalCollectedPaise ?? 0),
        totalOutstandingPaise: Number(collectionRes.totalOutstandingPaise ?? 0),
        collectionRate: Number(collectionRes.collectionRate ?? 0),
      }
    : null;

  return {
    collection,
    memberOutstanding: Array.isArray(memberOutstandingRes?.members) ? memberOutstandingRes!.members : [],
    aging: Array.isArray(agingRes?.buckets) ? agingRes!.buckets : [],
  };
}

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [inviteCode, setInviteCode] = useState("");
  const [maintenance, setMaintenance] = useState<PopulatedMaintenance[]>([]);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [access, setAccess] = useState<"loading" | "allowed" | "denied">("loading");
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [charts, setCharts] = useState<ChartsData | null>(null);
  const [reports, setReports] = useState<{
    collection: CollectionReport | null;
    memberOutstanding: MemberOutstanding[];
    aging: AgingBucket[];
  } | null>(null);

  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupUser, setLookupUser] = useState<LookupUser | null>(null);
  const [looking, setLooking] = useState(false);
  const [newMemberRole, setNewMemberRole] = useState<MembershipRole>("resident");
  const [newMemberFlat, setNewMemberFlat] = useState("");
  const [adding, setAdding] = useState(false);

  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [creating, setCreating] = useState(false);
  const [allMaintenanceMembers, setAllMaintenanceMembers] = useState(true);
  const [selectedMaintenanceMemberIds, setSelectedMaintenanceMemberIds] = useState<string[]>([]);
  const [useMaintenancePricing, setUseMaintenancePricing] = useState(true);
  const [maintenancePricingPlanId, setMaintenancePricingPlanId] = useState("");
  const [maintenancePricingPlans, setMaintenancePricingPlans] = useState<PricingPlanOption[]>([]);
  const [maintenancePricingLoading, setMaintenancePricingLoading] = useState(true);

  const activeMaintenancePricingPlans = maintenancePricingPlans.filter((plan) => plan.status === "active");
  const maintenancePricingEnabled = useMaintenancePricing && activeMaintenancePricingPlans.length > 0;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<ProfileResponse>("/users/profile");
        const role = data.profile.activeSociety?.role;
        if (!cancelled) setAccess(canUseSocietyWorkspace(role) ? "allowed" : "denied");
      } catch {
        if (!cancelled) setAccess("denied");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (access !== "allowed") return;
      try {
        const [data, chartsData, reportsData] = await Promise.all([
          fetchAdminData(),
          fetchAdminCharts(),
          fetchAdminReports(),
        ]);
        if (cancelled) return;
        setMembers(data.members);
        setInviteCode(data.inviteCode);
        setMaintenance(data.maintenance);
        setSummary(data.summary);
        setCharts(chartsData);
        setReports(reportsData);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load admin data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [access]);

  useEffect(() => {
    if (access !== "allowed") return;
    let cancelled = false;
    apiFetch<{ plans: PricingPlanOption[] }>("/admin/maintenance/pricing")
      .then((data) => {
        if (cancelled) return;
        const plans = Array.isArray(data.plans) ? data.plans : [];
        setMaintenancePricingPlans(plans);
        const active = plans.find((plan) => plan.status === "active");
        if (active) setMaintenancePricingPlanId(active._id);
      })
      .catch(() => {
        if (!cancelled) setMaintenancePricingPlans([]);
      })
      .finally(() => {
        if (!cancelled) setMaintenancePricingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [access]);

  async function refresh() {
    setRefreshing(true);
    try {
      const [data, chartsData, reportsData] = await Promise.all([
        fetchAdminData(),
        fetchAdminCharts(),
        fetchAdminReports(),
      ]);
      setMembers(data.members);
      setInviteCode(data.inviteCode);
      setMaintenance(data.maintenance);
      setSummary(data.summary);
      setCharts(chartsData);
      setReports(reportsData);
      setAuditRefresh((c) => c + 1);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not refresh data.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleLookup(event: React.FormEvent) {
    event.preventDefault();
    setLooking(true);
    setError("");
    setNotice("");
    setLookupUser(null);
    try {
      const data = await apiFetch<{ user: LookupUser | null }>(
        `/societies/members/lookup?email=${encodeURIComponent(lookupEmail.trim())}`
      );
      setLookupUser(data.user);
      if (!data.user) setError("No account exists with that email. Ask them to create an account first.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not look up the account.");
    } finally {
      setLooking(false);
    }
  }

  async function handleAddMember() {
    if (!lookupUser || lookupUser.alreadyMember) return;
    setAdding(true);
    setError("");
    setNotice("");
    try {
      await apiFetch("/societies/members", {
        method: "POST",
        body: { email: lookupUser.email, role: newMemberRole, flat: newMemberFlat },
      });
      setNotice(`${lookupUser.name} was added to the society.`);
      setLookupUser(null);
      setLookupEmail("");
      setNewMemberFlat("");
      setNewMemberRole("resident");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add the member.");
    } finally {
      setAdding(false);
    }
  }

  async function handleRoleChange(userId: string, role: MembershipRole) {
    setError("");
    setNotice("");
    try {
      await apiFetch(`/societies/members/${userId}`, { method: "PATCH", body: { role } });
      setNotice("Role updated.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update role.");
    }
  }

  async function handleRemoveMember(userId: string, name: string) {
    if (!window.confirm(`Remove ${name} from this society? Their history is kept.`)) return;
    setError("");
    setNotice("");
    try {
      await apiFetch(`/societies/members/${userId}`, { method: "DELETE" });
      setNotice(`${name} was removed from the society.`);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove member.");
    }
  }

  async function handleCreateMaintenance(event: React.FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError("");
    setNotice("");
    const memberIds = allMaintenanceMembers ? members.map((m) => m._id) : selectedMaintenanceMemberIds;
    if (memberIds.length === 0) {
      setError("Select at least one member.");
      setCreating(false);
      return;
    }
    if (useMaintenancePricing && activeMaintenancePricingPlans.length === 0) {
      setError("Create and activate a pricing plan first, or switch to manual amount.");
      setCreating(false);
      return;
    }
    try {
      const result = await apiFetch<{ count: number; skipped?: Array<{ reason: string }> }>("/admin/maintenance", {
        method: "POST",
        body: {
          memberIds,
          ...(maintenancePricingEnabled ? {} : { amount: Number(amount) }),
          dueDate,
          usePricing: maintenancePricingEnabled,
          pricingPlanId: maintenancePricingEnabled ? maintenancePricingPlanId : undefined,
          pricingDate: maintenancePricingEnabled ? `${dueDate}T00:00:00.000Z` : undefined,
        },
      });
      const skippedCount = result.skipped?.length ?? 0;
      setNotice(
        `Maintenance record${result.count === 1 ? "" : "s"} created for ${result.count} member${result.count === 1 ? "" : "s"}.${
          skippedCount ? ` ${skippedCount} member${skippedCount === 1 ? " was" : "s were"} skipped because pricing could not be applied.` : ""
        }`
      );
      setAmount("");
      setDueDate("");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the maintenance record.");
    } finally {
      setCreating(false);
    }
  }

  const billingStats = summary?.bills;
  const maintenanceStats = summary?.maintenance;

  if (access === "loading") {
    return (
      <AppShell>
        <PageHeader eyebrow="Society workspace" title="Committee workspace" description="Checking your society permissions..." />
        <div className="space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/70" />
          ))}
        </div>
      </AppShell>
    );
  }

  if (access === "denied") {
    return (
      <AppShell>
        <PageHeader eyebrow="Society workspace" title="Committee workspace" description="This workspace is shown according to your active society role." />
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-card">
          <p className="text-sm text-foreground">You do not have access to this panel for the active society.</p>
          <BackButton href="/dashboard" label="Back to dashboard" className="mt-4" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="w-full space-y-5 lg:space-y-6">
        <PageHeader
          eyebrow="Society workspace"
          title="Committee workspace"
          description="Manage the society features allowed for your active committee role."
          action={
            <>
              <Link href="/societies" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-muted">
                Switch society
              </Link>
              <button type="button" onClick={refresh} disabled={refreshing} className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Refreshing..." : "Refresh"}
              </button>
            </>
          }
        />

        {error && <Banner tone="error" message={error} />}
        {notice && <Banner tone="success" message={notice} />}

        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <div className="inline-flex min-w-full gap-1.5 rounded-2xl border border-border/80 bg-card p-1.5 shadow-card sm:min-w-0">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 py-2 text-xs font-medium transition-colors ${activeTab === tab.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard label="Members" value={loading ? "" : String(summary?.members ?? members.length)} detail="Active in this society" icon={<Users className="h-4 w-4" />} />
          <StatCard label="Bills issued" value={loading ? "" : String(billingStats?.total ?? 0)} detail="Across all periods" icon={<FileText className="h-4 w-4" />} />
          <StatCard label="Outstanding" value={loading ? "" : formatINRFromPaise((billingStats?.outstandingPaise ?? 0) + (maintenanceStats?.outstandingPaise ?? 0))} detail="Bills + legacy records" icon={<AlertCircle className="h-4 w-4" />} tone={(billingStats?.outstandingPaise ?? 0) + (maintenanceStats?.outstandingPaise ?? 0) > 0 ? "warning" : "success"} />
          <StatCard label="Collected" value={loading ? "" : formatINRFromPaise(billingStats?.collectedPaise ?? 0)} detail="Against generated bills" icon={<CheckCircle2 className="h-4 w-4" />} tone="success" />
        </section>

        {activeTab === "overview" && (
          <div className="grid gap-5 xl:grid-cols-12">
            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6 xl:col-span-5">
              <div className="flex items-center gap-2"><UserPlus className="h-4 w-4 text-primary" /><h2 className="text-sm font-medium text-foreground">Add a member</h2></div>
              <p className="mt-1 text-xs text-muted-foreground">Look up an existing account by email and add them to this society.</p>
              <form onSubmit={handleLookup} className="mt-4 flex gap-2">
                <input type="email" value={lookupEmail} onChange={(e) => setLookupEmail(e.target.value)} aria-label="Resident email address" placeholder="resident@example.com" required className={INPUT_CLASS} />
                <button type="submit" disabled={looking} className="inline-flex h-10 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50">{looking ? "Searching..." : "Find"}</button>
              </form>
              {lookupUser && !lookupUser.alreadyMember && (
                <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3.5">
                  <p className="text-xs font-medium text-foreground">{lookupUser.name}</p>
                  <p className="text-[11px] text-muted-foreground">{lookupUser.email}{lookupUser.phone ? ` · ${lookupUser.phone}` : ""}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <label className="block"><span className="mb-1 block text-[11px] font-medium text-muted-foreground">Role</span>
                      <select value={newMemberRole} onChange={(e) => setNewMemberRole(e.target.value as MembershipRole)} className={INPUT_CLASS}>
                        <option value="resident">Resident</option>
                        <option value="admin">Admin (promote)</option>
                      </select>
                    </label>
                    <label className="block"><span className="mb-1 block text-[11px] font-medium text-muted-foreground">Flat / unit</span>
                      <input type="text" value={newMemberFlat} onChange={(e) => setNewMemberFlat(e.target.value)} placeholder="B-402" className={INPUT_CLASS} />
                    </label>
                  </div>
                  <p className="mt-2 text-[10px] text-muted-foreground">Promoting to Admin auto-demotes the current admin (only 1 admin at a time).</p>
                  <button type="button" onClick={handleAddMember} disabled={adding} className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">{adding ? "Adding..." : "Add to society"}</button>
                </div>
              )}
              {lookupUser?.alreadyMember && <p className="mt-3 rounded-lg bg-amber/10 px-3 py-2 text-[11px] text-amber">That person is already a member of this society.</p>}
              {inviteCode && <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/70 pt-4"><span className="text-[11px] text-muted-foreground">Invite code</span><code className="rounded-md bg-muted px-2 py-1 font-mono text-xs tracking-[0.18em] text-foreground">{inviteCode}</code></div>}
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6 xl:col-span-7">
              <h2 className="text-sm font-medium text-foreground">Quick actions</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Jump to common admin tasks.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <QuickAction label="Generate / manage bills" desc="Create bills, edit, see totals" onClick={() => setActiveTab("bills")} icon={<TrendingUp className="h-4 w-4" />} />
                <QuickAction label="Members & roles" desc="Promote admin (1 at a time), remove" onClick={() => setActiveTab("members")} icon={<Users className="h-4 w-4" />} />
                <QuickAction label="Reports & charts" desc="Reports and charts in one place" href="/admin/reports" icon={<LayoutGrid className="h-4 w-4" />} />
                <QuickAction label="Audit & notifications" desc="See who changed what" onClick={() => setActiveTab("logs")} icon={<Bell className="h-4 w-4" />} />
                <QuickAction label="Role requests" desc="Review applications and assign access" href="/role-requests" icon={<UserPlus className="h-4 w-4" />} />
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border/70 bg-muted/20 p-3"><p className="text-[11px] text-muted-foreground">Total billed</p><p className="mt-1 text-base font-semibold text-foreground">{loading ? "" : formatINRFromPaise(billingStats?.billedPaise ?? 0)}</p></div>
                <div className="rounded-xl border border-border/70 bg-muted/20 p-3"><p className="text-[11px] text-muted-foreground">Legacy maintenance open</p><p className="mt-1 text-base font-semibold text-foreground">{loading ? "" : String(maintenanceStats?.open ?? 0)}</p></div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "members" && (
          <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
            <div className="flex flex-col gap-2 border-b border-border/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div><h2 className="text-sm font-medium text-foreground">Members</h2><p className="mt-0.5 text-xs text-muted-foreground">Manage society membership. Committee role applications are reviewed through the role approval flow.</p></div>
              <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">{members.length} members</span>
            </div>
            {loading ? (
              <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/70" />)}</div>
            ) : members.length === 0 ? (
              <div className="px-5 py-12 text-center"><p className="text-sm font-medium text-foreground">No members yet</p><p className="mt-1 text-xs text-muted-foreground">Add an existing account from Overview.</p></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left">
                  <thead><tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground"><th className="px-5 py-3">Member</th><th className="px-5 py-3">Flat</th><th className="px-5 py-3">Joined</th><th className="px-5 py-3">Role</th><th className="px-5 py-3 text-right">Access</th></tr></thead>
                  <tbody className="divide-y divide-border/60 text-[13px]">
                    {members.map((member) => {
                      const initials = member.name.split(" ").map((p) => p[0]).join("").toUpperCase().slice(0, 2);
                      const isOwner = member.role === "owner";
                      return (
                        <tr key={member._id} className="transition-colors hover:bg-muted/25">
                          <td className="px-5 py-3.5"><div className="flex items-center gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">{initials}</span><div className="min-w-0"><p className="truncate font-medium text-foreground">{member.name}</p><p className="truncate text-[11px] text-muted-foreground">{member.email}</p></div></div></td>
                          <td className="px-5 py-3.5 text-muted-foreground">{member.flat || ""}</td>
                          <td className="px-5 py-3.5 text-muted-foreground">{formatDate(member.joinedAt)}</td>
                          <td className="px-5 py-3.5">{isOwner ? <StatusBadge variant="info" size="sm">Owner</StatusBadge> : (<select value={member.role} onChange={(e) => handleRoleChange(member._id, e.target.value as MembershipRole)} className="h-8 rounded-lg border border-border bg-card px-2 text-[11px] capitalize text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"><option value="resident">Resident</option><option value="admin">Admin</option></select>)}</td>
                          <td className="px-5 py-3.5 text-right">{isOwner ? <span className="text-[11px] text-muted-foreground"></span> : (<button type="button" onClick={() => handleRemoveMember(member._id, member.name)} aria-label={`Remove ${member.name}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === "maintenance" && (
          <div className="space-y-5">
            <form onSubmit={handleCreateMaintenance} className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
              <div><h2 className="text-sm font-medium text-foreground">Raise a maintenance charge</h2><p className="mt-0.5 text-xs text-muted-foreground">Create a legacy maintenance record for selected members (bulk supported). These also appear in Bills.</p></div>
              <div className="mt-5 grid gap-4 lg:grid-cols-3">
                <div className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Members</span>
                  <div className="flex gap-2 text-[11px]">
                    <button type="button" className="text-primary underline" onClick={() => { setAllMaintenanceMembers(true); setSelectedMaintenanceMemberIds([]); }}>All</button>
                    <button type="button" className="text-primary underline" onClick={() => { setAllMaintenanceMembers(false); setSelectedMaintenanceMemberIds(members.map((m) => m._id)); }}>Select all</button>
                    <button type="button" className="text-muted-foreground underline" onClick={() => { setAllMaintenanceMembers(false); setSelectedMaintenanceMemberIds([]); }}>Clear</button>
                  </div>
                  <div className="mt-2 max-h-40 overflow-auto rounded-[10px] border border-input bg-card p-2 text-xs">
                    <label className="mb-2 flex items-center gap-2 font-medium"><input type="checkbox" checked={allMaintenanceMembers} onChange={(e) => { setAllMaintenanceMembers(e.target.checked); if (e.target.checked) setSelectedMaintenanceMemberIds([]); }} />All active members ({members.length})</label>
                    {!allMaintenanceMembers && members.map((member) => (<label key={member._id} className="flex items-center gap-2 py-1"><input type="checkbox" checked={selectedMaintenanceMemberIds.includes(member._id)} onChange={() => setSelectedMaintenanceMemberIds((prev) => prev.includes(member._id) ? prev.filter((x) => x !== member._id) : [...prev, member._id])} /><span>{member.name}{member.flat ? ` (${member.flat})` : ""}</span></label>))}
                    {!allMaintenanceMembers && members.length === 0 && <p className="text-muted-foreground">No active members.</p>}
                  </div>
                </div>
                <div className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Amount (₹)</span>
                  <input type="number" min={1} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} required={!maintenancePricingEnabled} disabled={maintenancePricingEnabled} className={INPUT_CLASS} />
                  {maintenancePricingEnabled && <span className="mt-1 block text-[10px] text-muted-foreground">Calculated per flat from pricing rules.</span>}
                </div>
                <div className="block">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Pricing method</span>
                    <Link href="/admin/maintenance/pricing" className="text-[11px] text-primary underline underline-offset-2">Manage rules</Link>
                  </div>
                  <label className="flex min-h-10 items-center gap-2 rounded-[10px] border border-input bg-card px-3 text-xs text-foreground">
                    <input type="checkbox" checked={useMaintenancePricing} disabled={maintenancePricingLoading} onChange={(e) => setUseMaintenancePricing(e.target.checked)} className="h-3.5 w-3.5 accent-primary" />
                    Use active flat-wise pricing
                  </label>
                  {useMaintenancePricing && activeMaintenancePricingPlans.length > 0 ? (
                    <select value={maintenancePricingPlanId} onChange={(e) => setMaintenancePricingPlanId(e.target.value)} className={`mt-2 ${INPUT_CLASS}`} aria-label="Maintenance pricing plan">
                      {activeMaintenancePricingPlans.map((plan) => <option key={plan._id} value={plan._id}>{plan.name} · v{plan.currentVersionNumber ?? 1}</option>)}
                    </select>
                  ) : useMaintenancePricing && !maintenancePricingLoading ? (
                    <p className="mt-1 text-[10px] text-amber-600">No active plan. Create one or switch to manual amount.</p>
                  ) : null}
                </div>
                <label className="block"><span className="mb-1.5 block text-xs font-medium text-foreground">Due date</span><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required className={INPUT_CLASS} /></label>
              </div>
              <div className="mt-5 flex justify-end"><button type="submit" disabled={creating || members.length === 0 || (!allMaintenanceMembers && selectedMaintenanceMemberIds.length === 0) || (useMaintenancePricing && activeMaintenancePricingPlans.length === 0) || (!maintenancePricingEnabled && (!amount || Number(amount) <= 0))} className="inline-flex h-10 items-center justify-center rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">{creating ? "Creating..." : "Create record"}</button></div>
            </form>

            <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
              <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
                <div><h2 className="text-sm font-medium text-foreground">Legacy maintenance records</h2><p className="mt-0.5 text-xs text-muted-foreground">Charges raised outside the monthly bill ledger (also shown in Bills).</p></div>
                <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">{maintenance.length} records</span>
              </div>
              {loading ? (
                <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/70" />)}</div>
              ) : maintenance.length === 0 ? (
                <div className="px-5 py-12 text-center"><p className="text-sm font-medium text-foreground">No maintenance records yet</p><p className="mt-1 text-xs text-muted-foreground">Use the form above to raise the first charge.</p></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left">
                    <thead><tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground"><th className="px-5 py-3">Member</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Due</th><th className="px-5 py-3">Status</th></tr></thead>
                    <tbody className="divide-y divide-border/60 text-[13px]">
                      {maintenance.map((record) => (
                        <tr key={record._id} className="transition-colors hover:bg-muted/25">
                          <td className="px-5 py-3.5"><p className="font-medium text-foreground">{record.userId?.name ?? "Unknown member"}</p><p className="text-[11px] text-muted-foreground">{record.userId?.email ?? "Account removed"}</p></td>
                          <td className="px-5 py-3.5 font-medium text-foreground tabular-nums">{formatCurrency(record.pendingAmount)}</td>
                          <td className="px-5 py-3.5 text-muted-foreground">{formatDate(record.dueDate)}</td>
                          <td className="px-5 py-3.5"><StatusBadge variant={statusVariant(record.status)} size="sm">{record.status}</StatusBadge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "bills" && <BillingPanel members={members} onRefresh={refresh} />}

        {activeTab === "reports" && (
          <section className="grid gap-5 lg:grid-cols-12">
            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card lg:col-span-4">
              <h2 className="text-sm font-medium text-foreground">Collection summary</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Billed vs collected vs outstanding across periods.</p>
              <div className="mt-4 space-y-3">
                {reports ? (
                  <>
                    <div className="flex items-center justify-between py-2 border-b border-border/60">
                      <span className="text-xs text-muted-foreground">Total billed</span>
                      <span className="text-xs font-semibold tabular-nums text-foreground">
                        {formatINRFromPaise(reports.collection?.totalBilledPaise ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b border-border/60">
                      <span className="text-xs text-muted-foreground">Total collected</span>
                      <span className="text-xs font-semibold tabular-nums text-emerald-600">
                        {formatINRFromPaise(reports.collection?.totalCollectedPaise ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-xs text-muted-foreground">Total outstanding</span>
                      <span className="text-xs font-semibold tabular-nums text-amber-600">
                        {formatINRFromPaise(reports.collection?.totalOutstandingPaise ?? 0)}
                      </span>
                    </div>
                    <div className="mt-2 w-full bg-muted rounded-[8px] h-2">
                      <div
                        className="h-full bg-emerald-600 rounded-[8px]"
                        style={{
                          width:
                            reports.collection?.collectionRate ?? 0 > 0
                              ? Math.min(100, reports.collection?.collectionRate ?? 0)
                              : 0,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      Collection rate: {reports.collection ? `${reports.collection.collectionRate.toFixed(2)}%` : ""}
                    </p>
                  </>
                ) : (
                  <div className="h-12 animate-pulse rounded-lg bg-muted/70" />
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card lg:col-span-4">
              <h2 className="text-sm font-medium text-foreground">Member-wise outstanding</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Members with pending dues.</p>
              <div className="mt-4 max-h-64 overflow-auto rounded-xl border border-border/70">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="bg-muted/30 text-[10px] font-medium text-muted-foreground">
                      <th className="px-3 py-2">Member</th><th className="px-3 py-2 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(reports?.memberOutstanding ?? []).slice(0, 8).map((m) => (
                      <tr key={m._id} className="hover:bg-muted/25">
                        <td className="px-3 py-2 font-medium text-foreground truncate max-w-[140px]">
                          <span className="block truncate">{m.name}</span>
                          {m.flat ? <span className="block text-[10px] text-muted-foreground">{m.flat}</span> : null}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">{formatINRFromPaise(m.totalOutstandingPaise)}</td>
                      </tr>
                    ))}
                    {(reports?.memberOutstanding?.length ?? 0) === 0 && (
                      <tr><td colSpan={2} className="px-3 py-4 text-center text-xs text-muted-foreground">No outstanding dues.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card lg:col-span-4">
              <h2 className="text-sm font-medium text-foreground">Aging analysis</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Outstanding by age bucket.</p>
              <div className="mt-4 space-y-2">
                {(reports?.aging ?? []).map((b) => (
                  <div key={b.bucket} className="flex items-center justify-between gap-3 text-xs">
                    <span className="min-w-[92px] text-muted-foreground">{b.bucket}</span>
                    <div className="flex-1 h-1.5 bg-muted/50 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{
                          width: `${Math.min(
                            100,
                            (b.amountPaise / Math.max(1, ...((reports?.aging ?? []).map((x) => x.amountPaise)))) * 100
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="text-right tabular-nums font-medium text-foreground whitespace-nowrap">{formatINRFromPaise(b.amountPaise)} ({b.count})</span>
                  </div>
                ))}
                {(reports?.aging?.length ?? 0) === 0 && (
                  <p className="text-xs text-muted-foreground">No aging data.</p>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === "charts" && (
          <section className="grid gap-5 lg:grid-cols-12">
            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card lg:col-span-7">
              <h2 className="text-sm font-medium text-foreground">Billing &amp; collection trend</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Billed, collected and outstanding by period.</p>
              <div className="mt-4 h-72 w-full flex items-end gap-2 px-2 border-b border-border/70 pb-2">
                {(charts?.points ?? []).map((p) => {
                  const max = Math.max(
                    1,
                    ...(charts?.points.map((x) => Math.max(x.billed, x.collected, x.outstanding)) ?? [0])
                  );
                  const billedH = Math.max(6, (p.billed / max) * 180);
                  const collectedH = Math.max(6, (p.collected / max) * 180);
                  const outstandingH = Math.max(6, (p.outstanding / max) * 180);
                  return (
                    <div key={p.period} className="flex flex-col items-center gap-1 w-20">
                      <div className="flex h-full gap-1">
                        <div className="h-[180px] w-5 flex flex-col justify-end rounded-t-[6px] bg-blue-500/40">
                          <div className="h-0 w-full bg-blue-500 transition-all duration-500" style={{ height: `${billedH}px` }} />
                        </div>
                        <div className="h-[180px] w-5 flex flex-col justify-end rounded-t-[6px] bg-emerald-500/40">
                          <div className="h-0 w-full bg-emerald-500 transition-all duration-500" style={{ height: `${collectedH}px` }} />
                        </div>
                        <div className="h-[180px] w-5 flex flex-col justify-end rounded-t-[6px] bg-amber-500/40">
                          <div className="h-0 w-full bg-amber-500 transition-all duration-500" style={{ height: `${outstandingH}px` }} />
                        </div>
                      </div>
                      <span className="text-[10px] text-muted-foreground truncate w-full">{p.period}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-500/60" /> Billed</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500/60" /> Collected</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500/60" /> Outstanding</span>
              </div>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card lg:col-span-5">
              <h2 className="text-sm font-medium text-foreground">Totals</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Aggregate across all periods.</p>
              <div className="mt-4 space-y-3">
                {[
                  { label: "Total billed", value: charts?.totals.billed ?? 0 },
                  { label: "Total collected", value: charts?.totals.collected ?? 0 },
                  { label: "Total outstanding", value: charts?.totals.outstanding ?? 0 },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between py-2 border-b border-border/60 last:border-b-0">
                    <span className="text-xs text-muted-foreground">{item.label}</span>
                    <span className="text-xs font-semibold tabular-nums text-foreground">{formatINRFromPaise(item.value)}</span>
                  </div>
                ))}
                <div className="mt-3 pt-3 border-t border-border/70">
                  <p className="text-[10px] text-muted-foreground">Positive (collected)</p>
                  <p className="text-xs font-semibold text-emerald-600">{formatINRFromPaise(charts?.positive ?? 0)}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">Negative (outstanding)</p>
                  <p className="text-xs font-semibold text-amber-600">{formatINRFromPaise(charts?.negative ?? 0)}</p>
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === "logs" && (
          <div className="space-y-5">
            <NotificationPanel />
            <AuditLogPanel refreshToken={auditRefresh} />
          </div>
        )}
      </div>
    </AppShell>
  );
}

function Banner({ tone, message }: { tone: "error" | "success"; message: string }) {
  const isError = tone === "error";
  return (
    <div role={isError ? "alert" : "status"} aria-live={isError ? "assertive" : "polite"} className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${isError ? "border-destructive/20 bg-destructive/[0.06] text-destructive" : "border-emerald/20 bg-emerald/[0.07] text-emerald"}`}>
      {isError ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{message}</span>
    </div>
  );
}

function StatCard({ label, value, detail, icon, tone = "default" }: { label: string; value: string; detail: string; icon: React.ReactNode; tone?: "default" | "success" | "warning" }) {
  const toneClasses = { default: "text-muted-foreground bg-muted", success: "text-emerald-600 bg-emerald-500/10", warning: "text-amber-600 bg-amber-500/10" }[tone];
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 truncate text-[22px] font-semibold tracking-[-0.03em] text-foreground tabular-nums">{value}</p>
          <p className="mt-1.5 text-[11px] text-muted-foreground">{detail}</p>
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${toneClasses}`}>{icon}</div>
      </div>
    </div>
  );
}

function QuickAction({ label, desc, icon, onClick, href }: { label: string; desc: string; icon: React.ReactNode; onClick?: () => void; href?: string }) {
  const className = "flex items-start gap-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 text-left transition-colors hover:bg-muted/50";
  const content = (
    <>
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</div>
      <div className="min-w-0"><p className="text-xs font-medium text-foreground">{label}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{desc}</p></div>
    </>
  );
  if (href) return <Link href={href} className={className}>{content}</Link>;
  return <button type="button" onClick={onClick} className={className}>{content}</button>;
}
