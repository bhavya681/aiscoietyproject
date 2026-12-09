import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, CheckCircle2, XCircle, MoreHorizontal, Shield } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import { formatINRFromPaise } from "@/app/lib/money";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getAlertsData(searchParams: URLSearchParams) {
  const { default: AuditLog } = await import("@/app/models/AuditLog");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: PaymentAllocation } = await import("@/app/models/PaymentAllocation");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const severity = searchParams.get("severity");
  const category = searchParams.get("category");
  const acknowledged = searchParams.get("acknowledged");

  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const alerts: Array<{
    id: string;
    severity: "critical" | "warning" | "info";
    category: string;
    title: string;
    description: string;
    societyId?: string;
    societyName?: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
    createdAt: Date;
    acknowledged: boolean;
    metadata?: Record<string, unknown>;
  }> = [];

  const [
    failedPayments,
    suspiciousReversals,
    failedInterestCalcs,
    excessiveWaivers,
    duplicateBills,
    paymentReconciliationMismatches,
    societySuspensions,
    platformAdminChanges,
    dbErrors,
  ] = await Promise.all([
    Payment.countDocuments({ status: "failed", createdAt: { $gte: oneDayAgo } }),
    PaymentAllocation.countDocuments({ reversedAt: { $gte: oneDayAgo } }),
    InterestCalculation.countDocuments({ status: "superseded", calculationTimestamp: { $gte: sevenDaysAgo } }),
    InterestWaiver.aggregate([
      { $match: { createdAt: { $gte: sevenDaysAgo } } },
      { $group: { _id: "$societyId", count: { $sum: 1 }, total: { $sum: "$amountPaise" } } },
      { $match: { count: { $gte: 10 } } },
    ]),
    Bill.aggregate([
      { $match: { createdAt: { $gte: sevenDaysAgo } } },
      { $group: { _id: { societyId: "$societyId", userId: "$userId", billingPeriod: "$billingPeriod" }, count: { $sum: 1 } } },
      { $match: { count: { $gte: 2 } } },
    ]),
    Payment.aggregate([
      { $match: { status: "success", createdAt: { $gte: sevenDaysAgo } } },
      { $group: { _id: "$billId", count: { $sum: 1 } } },
      { $match: { count: { $gte: 2 } } },
    ]),
    AuditLog.countDocuments({ action: "society.suspended", createdAt: { $gte: sevenDaysAgo } }),
    AuditLog.countDocuments({ action: { $in: ["platform_admin.granted", "platform_admin.revoked"] }, createdAt: { $gte: sevenDaysAgo } }),
    AuditLog.countDocuments({ action: { $regex: "error|failed", $options: "i" }, createdAt: { $gte: oneDayAgo } }),
  ]);

  const societyIds = [...new Set([
    ...excessiveWaivers.map(w => String(w._id)),
    ...duplicateBills.map(d => String(d._id.societyId)),
  ])];

  const societies = await Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean();
  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));

  if (failedPayments > 0) {
    alerts.push({
      id: `alert-failed-payments`,
      severity: failedPayments > 10 ? "critical" : "warning",
      category: "payments",
      title: `${failedPayments} failed payment${failedPayments > 1 ? "s" : ""} in 24h`,
      description: `Monitor payment failures across societies. Consider investigating payment gateway issues.`,
      relatedEntityType: "Payment",
      createdAt: oneDayAgo,
      acknowledged: false,
      metadata: { count: failedPayments },
    });
  }

  if (suspiciousReversals > 0) {
    alerts.push({
      id: `alert-reversals`,
      severity: "warning",
      category: "reversals",
      title: `${suspiciousReversals} payment reversal${suspiciousReversals > 1 ? "s" : ""} in 24h`,
      description: `Unusual reversal activity detected. Review for potential fraud or errors.`,
      relatedEntityType: "PaymentAllocation",
      createdAt: oneDayAgo,
      acknowledged: false,
      metadata: { count: suspiciousReversals },
    });
  }

  if (failedInterestCalcs > 0) {
    alerts.push({
      id: `alert-interest-failed`,
      severity: "warning",
      category: "interest",
      title: `${failedInterestCalcs} superseded interest calculation${failedInterestCalcs > 1 ? "s" : ""} in 7d`,
      description: `Multiple interest recalculations may indicate configuration issues.`,
      relatedEntityType: "InterestCalculation",
      createdAt: sevenDaysAgo,
      acknowledged: false,
      metadata: { count: failedInterestCalcs },
    });
  }

  for (const w of excessiveWaivers) {
    const society = societyMap.get(String(w._id));
    alerts.push({
      id: `alert-waivers-${w._id}`,
      severity: "warning",
      category: "waivers",
      title: `Excessive waivers in ${society?.name || "Unknown"}`,
      description: `${w.count} waivers totaling ${formatINRFromPaise(w.total)} in 7 days. Review waiver approvals.`,
      societyId: String(w._id),
      societyName: society?.name,
      relatedEntityType: "InterestWaiver",
      createdAt: sevenDaysAgo,
      acknowledged: false,
      metadata: { count: w.count, total: w.total },
    });
  }

  if (duplicateBills.length > 0) {
    alerts.push({
      id: `alert-duplicate-bills`,
      severity: "critical",
      category: "billing",
      title: `${duplicateBills.length} potential duplicate bill${duplicateBills.length > 1 ? "s" : ""} detected`,
      description: `Multiple bills found for same society/user/period. Investigate billing generation.`,
      relatedEntityType: "Bill",
      createdAt: sevenDaysAgo,
      acknowledged: false,
      metadata: { count: duplicateBills.length },
    });
  }

  if (paymentReconciliationMismatches.length > 0) {
    alerts.push({
      id: `alert-reconciliation`,
      severity: "critical",
      category: "payments",
      title: `${paymentReconciliationMismatches.length} payment reconciliation mismatch${paymentReconciliationMismatches.length > 1 ? "es" : ""}`,
      description: `Multiple payments allocated to same bill. Review payment allocations.`,
      relatedEntityType: "Payment",
      createdAt: sevenDaysAgo,
      acknowledged: false,
      metadata: { count: paymentReconciliationMismatches.length },
    });
  }

  if (societySuspensions > 0) {
    alerts.push({
      id: `alert-society-suspended`,
      severity: "info",
      category: "societies",
      title: `${societySuspensions} society suspension${societySuspensions > 1 ? "s" : ""} in 7d`,
      description: `Society suspension events recorded. Review audit logs for details.`,
      relatedEntityType: "Society",
      createdAt: sevenDaysAgo,
      acknowledged: false,
      metadata: { count: societySuspensions },
    });
  }

  if (platformAdminChanges > 0) {
    alerts.push({
      id: `alert-platform-admin`,
      severity: "critical",
      category: "security",
      title: `${platformAdminChanges} platform admin change${platformAdminChanges > 1 ? "s" : ""} in 7d`,
      description: `Platform administrator privileges were modified. Verify all changes are authorized.`,
      relatedEntityType: "User",
      createdAt: sevenDaysAgo,
      acknowledged: false,
      metadata: { count: platformAdminChanges },
    });
  }

  if (dbErrors > 0) {
    alerts.push({
      id: `alert-db-errors`,
      severity: "critical",
      category: "system",
      title: `${dbErrors} database error${dbErrors > 1 ? "s" : ""} logged in 24h`,
      description: `System errors detected in audit logs. Check application logs.`,
      relatedEntityType: "AuditLog",
      createdAt: oneDayAgo,
      acknowledged: false,
      metadata: { count: dbErrors },
    });
  }

  let filteredAlerts = alerts;
  if (severity) filteredAlerts = filteredAlerts.filter(a => a.severity === severity);
  if (category) filteredAlerts = filteredAlerts.filter(a => a.category === category);
  if (acknowledged === "true") filteredAlerts = filteredAlerts.filter(a => a.acknowledged);
  if (acknowledged === "false") filteredAlerts = filteredAlerts.filter(a => !a.acknowledged);

  filteredAlerts.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const total = filteredAlerts.length;
  const skip = (page - 1) * limit;
  const paginatedAlerts = filteredAlerts.slice(skip, skip + limit);

  return { data: paginatedAlerts, total, page, limit, summary: { critical: alerts.filter(a => a.severity === "critical").length, warning: alerts.filter(a => a.severity === "warning").length, info: alerts.filter(a => a.severity === "info").length } };
}

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [alertsData] = await Promise.all([getAlertsData(searchParamsObj)]);

  const { data, total, page, limit, summary } = alertsData;
  const totalPages = Math.ceil(total / limit);

  const filterSeverity = searchParamsObj.get("severity") || "";
  const filterCategory = searchParamsObj.get("category") || "";
  const filterAcknowledged = searchParamsObj.get("acknowledged") || "";

  type AlertRow = {
    id: string;
    severity: "critical" | "warning" | "info";
    category: string;
    title: string;
    description: string;
    societyId?: string;
    societyName?: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
    createdAt: Date;
    acknowledged: boolean;
    metadata?: Record<string, unknown>;
  };

  const columns = [
    { key: "severity", header: "Severity", mobileLabel: "Severity", render: (row: AlertRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.severity === "critical" ? "bg-destructive-100 text-destructive-800" :
        row.severity === "warning" ? "bg-amber-100 text-amber-800" :
        "bg-blue-100 text-blue-800"
      }`}>
        {row.severity.toUpperCase()}
      </span>
    ) },
    { key: "category", header: "Category", mobileLabel: "Category", render: (row: AlertRow) => (
      <span className="px-2 py-0.5 rounded bg-muted/50 text-[11px] font-medium capitalize">{row.category}</span>
    ) },
    { key: "title", header: "Alert", mobileLabel: "Alert", render: (row: AlertRow) => (
      <div>
        <p className="font-medium text-foreground">{row.title}</p>
        <p className="text-[11px] text-muted-foreground">{row.description}</p>
      </div>
    ) },
    { key: "society", header: "Society", render: (row: AlertRow) => row.societyName ? (
      <Link href={`/main-admin/societies/${row.societyId}`} className="font-medium text-foreground hover:underline">
        {row.societyName}
      </Link>
    ) : "Platform-wide", hidden: true, breakpoint: "md" as const },
    { key: "relatedEntityType", header: "Related", render: (row: AlertRow) => row.relatedEntityType ? (
      <span className="font-mono text-[11px]">{row.relatedEntityType}</span>
    ) : "", hidden: true, breakpoint: "lg" as const },
    { key: "acknowledged", header: "Status", mobileLabel: "Status", render: (row: AlertRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.acknowledged ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
      }`}>
        {row.acknowledged ? "Acknowledged" : "Open"}
      </span>
    ) },
    { key: "createdAt", header: "Detected", mobileLabel: "Detected", render: (row: AlertRow) => formatDate(row.createdAt) },
    { key: "actions", header: "Actions", mobileLabel: "Actions", className: "text-right", render: (row: AlertRow) => (
      <div className="flex items-center justify-end gap-1.5">
        <button
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title={row.acknowledged ? "Mark as unacknowledged" : "Acknowledge"}
        >
          {row.acknowledged ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
        </button>
        <button className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>
    ) },
  ];

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Platform monitoring"
        title="Alert Center"
        description="Automated detection of anomalies, failures, and suspicious patterns across all societies."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Critical" value={summary.critical} tone="danger" icon={<AlertTriangle className="h-5 w-5 text-destructive" />} />
        <StatCard label="Warning" value={summary.warning} tone="warning" icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Info" value={summary.info} icon={<Bell className="h-5 w-5 text-blue-500" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search alerts..."
          filters={[
            { key: "severity", label: "Severity", options: [
              { value: "", label: "All" },
              { value: "critical", label: "Critical" },
              { value: "warning", label: "Warning" },
              { value: "info", label: "Info" },
            ], value: filterSeverity },
            { key: "category", label: "Category", options: [
              { value: "", label: "All" },
              { value: "payments", label: "Payments" },
              { value: "reversals", label: "Reversals" },
              { value: "interest", label: "Interest" },
              { value: "waivers", label: "Waivers" },
              { value: "billing", label: "Billing" },
              { value: "societies", label: "Societies" },
              { value: "security", label: "Security" },
              { value: "system", label: "System" },
            ], value: filterCategory },
            { key: "acknowledged", label: "Status", options: [
              { value: "", label: "All" },
              { value: "true", label: "Acknowledged" },
              { value: "false", label: "Open" },
            ], value: filterAcknowledged },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row.id}
            emptyMessage="No alerts detected"
            emptyIcon={<Shield className="h-8 w-8 text-emerald-500" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} alerts
            </p>
            <div className="flex items-center gap-2">
              <Link href={`?page=${page - 1}&severity=${filterSeverity}&category=${filterCategory}&acknowledged=${filterAcknowledged}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50">Previous</Link>
              <Link href={`?page=${page + 1}&severity=${filterSeverity}&category=${filterCategory}&acknowledged=${filterAcknowledged}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50">Next</Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
