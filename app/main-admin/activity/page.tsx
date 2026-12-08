import { Suspense } from "react";
import Link from "next/link";
import { Activity, Building2, Users, DollarSign, FileText, Shield, AlertTriangle } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getActivityStats() {
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: AuditLog } = await import("@/app/models/AuditLog");

  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [newSocieties, newUsers, newBills, newPayments, recentAudits] = await Promise.all([
    Society.countDocuments({ createdAt: { $gte: oneDayAgo } }).catch(() => 0),
    User.countDocuments({ createdAt: { $gte: oneDayAgo } }).catch(() => 0),
    Bill.countDocuments({ createdAt: { $gte: oneDayAgo } }).catch(() => 0),
    Payment.countDocuments({ createdAt: { $gte: oneDayAgo }, status: "success" }).catch(() => 0),
    AuditLog.countDocuments({ createdAt: { $gte: oneDayAgo } }).catch(() => 0),
  ]);

  return {
    newSocieties,
    newUsers,
    newBills,
    newPayments,
    recentAudits,
  };
}

async function getActivityData(searchParams: URLSearchParams) {
  const { default: AuditLog } = await import("@/app/models/AuditLog");
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: Membership } = await import("@/app/models/Membership");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const type = searchParams.get("type");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");

  const dateFilter: Record<string, unknown> = {};
  if (fromDate) dateFilter.$gte = new Date(fromDate);
  if (toDate) dateFilter.$lte = new Date(toDate);

  const types = type ? [type] : ["society_created", "user_registered", "bill_generated", "payment_received", "interest_calculated", "waiver_approved", "member_joined", "audit_event"];

  const activities: Array<{
    id: string;
    type: string;
    title: string;
    description: string;
    societyId?: string;
    societyName?: string;
    actorId?: string;
    actorName?: string;
    severity: "info" | "success" | "warning" | "critical";
    timestamp: Date;
    metadata?: Record<string, unknown>;
  }> = [];

  const [societies, users, bills, payments, calcs, waivers, memberships, audits] = await Promise.all([
    types.includes("society_created") ? Society.find({ createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("user_registered") ? User.find({ createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("bill_generated") ? Bill.find({ createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("payment_received") ? Payment.find({ ...dateFilter, status: "success", createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("interest_calculated") ? InterestCalculation.find({ status: "active", calculationTimestamp: dateFilter }).sort({ calculationTimestamp: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("waiver_approved") ? InterestWaiver.find({ createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("member_joined") ? Membership.find({ createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
    types.includes("audit_event") ? AuditLog.find({ createdAt: dateFilter }).sort({ createdAt: -1 }).limit(100).lean().catch(() => []) : [],
  ]);

  const societyIds = [...new Set([
    ...societies.map(s => String(s._id)),
    ...bills.map(b => String(b.societyId)),
    ...payments.map(p => String(p.societyId)).filter(Boolean),
    ...calcs.map(c => String(c.societyId)),
    ...waivers.map(w => String(w.societyId)),
    ...memberships.map(m => String(m.societyId)),
    ...audits.map(a => String(a.societyId)),
  ])];

  const actorIds = [...new Set([
    ...societies.map(s => String(s.createdBy)),
    ...bills.map(b => String(b.createdBy)),
    ...payments.map(p => String(p.verifiedBy)).filter(Boolean),
    ...calcs.map(c => String(c.actorId)),
    ...waivers.map(w => String(w.actorId)),
    ...audits.map(a => String(a.actorId)),
  ])];

  const [societyMap, actorMap] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean().catch(() => []).then(s => new Map((s || []).map(soc => [String(soc._id), { name: soc.name, slug: soc.slug }]))),
    User.find({ _id: { $in: actorIds } }).select("_id name email").lean().catch(() => []).then(u => new Map((u || []).map(usr => [String(usr._id), { name: usr.name, email: usr.email }]))),
  ]);

  for (const s of societies) {
    const society = societyMap.get(String(s._id));
    activities.push({
      id: `soc-${s._id}`,
      type: "society_created",
      title: "New society registered",
      description: `${society?.name || s.name} (${society?.slug || s.slug}) created`,
      societyId: String(s._id),
      societyName: society?.name,
      actorId: String(s.createdBy),
      actorName: actorMap.get(String(s.createdBy))?.name,
      severity: "info",
      timestamp: s.createdAt,
      metadata: { slug: s.slug, address: s.address },
    });
  }

  for (const u of users) {
    activities.push({
      id: `usr-${u._id}`,
      type: "user_registered",
      title: "New user registered",
      description: `${u.name} (${u.email}) created account`,
      actorId: String(u._id),
      actorName: u.name,
      severity: "info",
      timestamp: u.createdAt,
      metadata: { role: u.role },
    });
  }

  for (const b of bills) {
    const society = societyMap.get(String(b.societyId));
    activities.push({
      id: `bill-${b._id}`,
      type: "bill_generated",
      title: "Bill generated",
      description: `Bill ${b.billNumber} for ${b.billingPeriod}`,
      societyId: String(b.societyId),
      societyName: society?.name,
      actorId: String(b.createdBy),
      actorName: actorMap.get(String(b.createdBy))?.name,
      severity: "info",
      timestamp: b.createdAt,
      metadata: { billNumber: b.billNumber, billingPeriod: b.billingPeriod, amount: b.principalPaise },
    });
  }

  for (const p of payments) {
    const society = p.societyId ? societyMap.get(String(p.societyId)) : null;
    activities.push({
      id: `pay-${p._id}`,
      type: "payment_received",
      title: "Payment received",
      description: `Payment of ${(p.amountPaise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 })} via ${p.paymentMethod}`,
      societyId: p.societyId ? String(p.societyId) : undefined,
      societyName: society?.name,
      actorId: p.verifiedBy ? String(p.verifiedBy) : undefined,
      actorName: p.verifiedBy ? actorMap.get(String(p.verifiedBy))?.name : undefined,
      severity: "success",
      timestamp: p.createdAt,
      metadata: { amount: p.amountPaise, method: p.paymentMethod, transactionId: p.transactionId },
    });
  }

  for (const c of calcs) {
    const society = societyMap.get(String(c.societyId));
    activities.push({
      id: `calc-${c._id}`,
      type: "interest_calculated",
      title: "Interest calculated",
      description: `Interest ${(c.interestPaise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 })} calculated for bill ${c.billId}`,
      societyId: String(c.societyId),
      societyName: society?.name,
      actorId: String(c.actorId),
      actorName: actorMap.get(String(c.actorId))?.name,
      severity: "info",
      timestamp: c.calculationTimestamp,
      metadata: { interest: c.interestPaise, asOfDate: c.asOfDate },
    });
  }

  for (const w of waivers) {
    const society = societyMap.get(String(w.societyId));
    activities.push({
      id: `wav-${w._id}`,
      type: "waiver_approved",
      title: "Interest waived",
      description: `Waiver of ${(w.amountPaise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 })} approved`,
      societyId: String(w.societyId),
      societyName: society?.name,
      actorId: String(w.actorId),
      actorName: actorMap.get(String(w.actorId))?.name,
      severity: "warning",
      timestamp: w.createdAt,
      metadata: { amount: w.amountPaise, reason: w.reason },
    });
  }

  for (const m of memberships) {
    const society = societyMap.get(String(m.societyId));
    const user = actorMap.get(String(m.userId));
    activities.push({
      id: `mem-${m._id}`,
      type: "member_joined",
      title: "Member joined society",
      description: `${user?.name || "User"} joined as ${m.role}`,
      societyId: String(m.societyId),
      societyName: society?.name,
      actorId: String(m.userId),
      actorName: user?.name,
      severity: "info",
      timestamp: m.createdAt,
      metadata: { role: m.role, flat: m.flat },
    });
  }

  for (const a of audits) {
    const society = societyMap.get(String(a.societyId));
    activities.push({
      id: `aud-${a._id}`,
      type: "audit_event",
      title: `Audit: ${a.action}`,
      description: `${a.entityType} ${a.entityId} - ${a.reason || "No reason"}`,
      societyId: String(a.societyId),
      societyName: society?.name,
      actorId: String(a.actorId),
      actorName: actorMap.get(String(a.actorId))?.name,
      severity: a.action.includes("error") || a.action.includes("failed") ? "critical" : "info",
      timestamp: a.createdAt,
      metadata: { action: a.action, entityType: a.entityType, entityId: a.entityId },
    });
  }

  activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  const total = activities.length;
  const skip = (page - 1) * limit;
  const paginated = activities.slice(skip, skip + limit);

  return { data: paginated, total, page, limit };
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, activityData] = await Promise.all([
    getActivityStats().catch(() => ({
      newSocieties: 0,
      newUsers: 0,
      newBills: 0,
      newPayments: 0,
      recentAudits: 0,
    })),
    getActivityData(searchParamsObj).catch(() => ({ data: [], total: 0, page: 1, limit: 25 })),
  ]);

  const { data, total, page, limit } = activityData;
  const totalPages = Math.ceil(total / limit);

  const filterType = searchParamsObj.get("type") || "";
  const filterFromDate = searchParamsObj.get("fromDate") || "";
  const filterToDate = searchParamsObj.get("toDate") || "";

  type ActivityRow = {
    id: string;
    type: string;
    title: string;
    description: string;
    societyId?: string;
    societyName?: string;
    actorId?: string;
    actorName?: string;
    severity: "info" | "success" | "warning" | "critical";
    timestamp: Date;
    metadata?: Record<string, unknown>;
  };

  const typeIcons: Record<string, React.ReactNode> = {
    society_created: <Building2 className="h-4 w-4 text-primary" />,
    user_registered: <Users className="h-4 w-4 text-blue-500" />,
    bill_generated: <FileText className="h-4 w-4 text-amber-500" />,
    payment_received: <DollarSign className="h-4 w-4 text-emerald-500" />,
    interest_calculated: <Shield className="h-4 w-4 text-indigo-500" />,
    waiver_approved: <AlertTriangle className="h-4 w-4 text-amber-500" />,
    member_joined: <Users className="h-4 w-4 text-green-500" />,
    audit_event: <Activity className="h-4 w-4 text-muted-foreground" />,
  };

  const typeLabels: Record<string, string> = {
    society_created: "Society Created",
    user_registered: "User Registered",
    bill_generated: "Bill Generated",
    payment_received: "Payment Received",
    interest_calculated: "Interest Calculated",
    waiver_approved: "Waiver Approved",
    member_joined: "Member Joined",
    audit_event: "Audit Event",
  };

  const columns = [
    { key: "type", header: "Type", mobileLabel: "Type", render: (row: ActivityRow) => (
      <div className="flex items-center gap-2">
        {typeIcons[row.type] || <Activity className="h-4 w-4" />}
        <span className="font-medium capitalize">{typeLabels[row.type] || row.type}</span>
      </div>
    ) },
    { key: "title", header: "Event", mobileLabel: "Event", render: (row: ActivityRow) => (
      <div>
        <p className="font-medium text-foreground">{row.title}</p>
        <p className="text-[11px] text-muted-foreground">{row.description}</p>
      </div>
    ) },
    { key: "society", header: "Society", render: (row: ActivityRow) => row.societyName ? (
      <Link href={`/main-admin/societies/${row.societyId}`} className="font-medium text-foreground hover:underline">
        {row.societyName}
      </Link>
    ) : "—", hidden: true, breakpoint: "md" as const },
    { key: "actor", header: "Actor", render: (row: ActivityRow) => row.actorName ? (
      <div>
        <p className="font-medium text-foreground">{row.actorName}</p>
        {row.actorId && <p className="text-[11px] text-muted-foreground">{row.actorId.slice(-8)}</p>}
      </div>
    ) : "System", hidden: true, breakpoint: "md" as const },
    { key: "severity", header: "Severity", render: (row: ActivityRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.severity === "critical" ? "bg-destructive-100 text-destructive-800" :
        row.severity === "warning" ? "bg-amber-100 text-amber-800" :
        row.severity === "success" ? "bg-emerald-100 text-emerald-800" :
        "bg-muted text-muted-foreground"
      }`}>
        {row.severity}
      </span>
    ), hidden: true, breakpoint: "lg" as const },
    { key: "timestamp", header: "Time", mobileLabel: "Time", render: (row: ActivityRow) => formatDate(row.timestamp) },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `type=${filterType}&fromDate=${filterFromDate}&toDate=${filterToDate}`;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Platform activity"
        title="Recent Activity"
        description="Real-time feed of key events across all societies."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="New Societies (24h)" value={stats.newSocieties} icon={<Building2 className="h-5 w-5 text-primary" />} />
        <StatCard label="New Users (24h)" value={stats.newUsers} icon={<Users className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Bills Generated (24h)" value={stats.newBills} icon={<FileText className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Payments (24h)" value={stats.newPayments} icon={<DollarSign className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Audit Events (24h)" value={stats.recentAudits} icon={<Activity className="h-5 w-5 text-muted-foreground" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search activity..."
          filters={[
            { key: "type", label: "Type", options: [
              { value: "", label: "All Types" },
              { value: "society_created", label: "Society Created" },
              { value: "user_registered", label: "User Registered" },
              { value: "bill_generated", label: "Bill Generated" },
              { value: "payment_received", label: "Payment Received" },
              { value: "interest_calculated", label: "Interest Calculated" },
              { value: "waiver_approved", label: "Waiver Approved" },
              { value: "member_joined", label: "Member Joined" },
              { value: "audit_event", label: "Audit Event" },
            ], value: filterType },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row.id}
            emptyMessage="No recent activity"
            emptyIcon={<Activity className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} events
            </p>
            <div className="flex items-center gap-2">
              <Link href={`?page=${prevPage}&${baseParams}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50">Previous</Link>
              <Link href={`?page=${nextPage}&${baseParams}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50">Next</Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}