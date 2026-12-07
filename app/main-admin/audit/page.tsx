import { Suspense } from "react";
import Link from "next/link";
import { History, Shield, FileText, Users, DollarSign } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getAuditStats() {
  const { default: AuditLog } = await import("@/app/models/AuditLog");
  const { default: Society } = await import("@/app/models/Society");

  const [logs, societies, actions, entityTypes] = await Promise.all([
    AuditLog.countDocuments(),
    Society.find().select("_id name slug").lean(),
    AuditLog.distinct("action"),
    AuditLog.distinct("entityType"),
  ]);

  return {
    totalLogs: logs,
    societies: societies.map(s => ({ value: String(s._id), label: `${s.name} (${s.slug})` })),
    actions: actions.sort(),
    entityTypes: entityTypes.sort(),
  };
}

interface AuditFilter {
  societyId?: string;
  action?: string;
  entityType?: string;
  actorId?: string;
  entityId?: string;
  createdAt?: { $gte?: Date; $lte?: Date };
}

async function getAuditData(searchParams: URLSearchParams) {
  const { default: AuditLog } = await import("@/app/models/AuditLog");
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "50");
  const societyId = searchParams.get("society");
  const action = searchParams.get("action");
  const entityType = searchParams.get("entityType");
  const actorId = searchParams.get("actor");
  const entityId = searchParams.get("entityId");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");

  const filter: AuditFilter = {};
  if (societyId) filter.societyId = societyId;
  if (action) filter.action = action;
  if (entityType) filter.entityType = entityType;
  if (actorId) filter.actorId = actorId;
  if (entityId) filter.entityId = entityId;
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(fromDate);
    if (toDate) filter.createdAt.$lte = new Date(toDate);
  }

  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  const societyIds = [...new Set(logs.map((l) => String(l.societyId)))];
  const actorIds = [...new Set(logs.map((l) => String(l.actorId)))];

  const [societies, actors] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
    User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
  ]);

  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
  const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

  const data = logs.map((log) => ({
    _id: String(log._id),
    society: societyMap.get(String(log.societyId)) || { name: "Unknown", slug: "unknown" },
    actor: actorMap.get(String(log.actorId)) || { name: "Unknown", email: "unknown" },
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    before: log.before,
    after: log.after,
    reason: log.reason ?? "",
    requestId: log.requestId ?? "",
    createdAt: log.createdAt,
  }));

  return { data, total, page, limit };
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, auditData] = await Promise.all([
    getAuditStats(),
    getAuditData(searchParamsObj),
  ]);

  const { data, total, page, limit } = auditData;
  const totalPages = Math.ceil(total / limit);

  const filterSociety = searchParamsObj.get("society") || "";
  const filterAction = searchParamsObj.get("action") || "";
  const filterEntityType = searchParamsObj.get("entityType") || "";

  type AuditRow = {
    _id: string;
    society: { name: string; slug: string; _id?: string } | null;
    actor: { name: string; email: string } | null;
    action: string;
    entityType: string;
    entityId: string;
    before: unknown;
    after: unknown;
    reason: string;
    requestId: string;
    createdAt: Date;
  };

  const columns = [
    { key: "society", header: "Society", mobileLabel: "Society", render: (row: AuditRow) => row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
        {row.society.name}
      </Link>
    ) : "—" },
    { key: "actor", header: "Actor", mobileLabel: "Actor", render: (row: AuditRow) => row.actor ? (
      <div>
        <p className="font-medium text-foreground">{row.actor.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.actor.email}</p>
      </div>
    ) : "—" },
    { key: "action", header: "Action", mobileLabel: "Action", render: (row: AuditRow) => (
      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-muted">{row.action}</span>
    ) },
    { key: "entityType", header: "Entity", mobileLabel: "Entity", render: (row: AuditRow) => (
      <span className="px-2 py-0.5 rounded bg-muted/50 text-[11px] font-medium">{row.entityType}</span>
    ) },
    { key: "entityId", header: "Entity ID", render: (row: AuditRow) => <span className="font-mono text-[11px]">{row.entityId}</span>, hidden: true, breakpoint: "md" as const },
    { key: "reason", header: "Reason", render: (row: AuditRow) => <span className="max-w-xs truncate">{row.reason || "—"}</span>, hidden: true, breakpoint: "lg" as const },
    { key: "createdAt", header: "Timestamp", mobileLabel: "Timestamp", render: (row: AuditRow) => formatDate(row.createdAt) },
    { key: "actions", header: "Actions", mobileLabel: "Actions", className: "text-right", render: (row: AuditRow) => (
      <div className="flex items-center justify-end gap-1.5">
        <button
          onClick={() => navigator.clipboard.writeText(JSON.stringify(row.before, null, 2))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Copy before state"
        >
          <FileText className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => navigator.clipboard.writeText(JSON.stringify(row.after, null, 2))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Copy after state"
        >
          <FileText className="h-3.5 w-3.5" />
        </button>
      </div>
    ) },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `society=${filterSociety}&action=${filterAction}&entityType=${filterEntityType}`;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global compliance"
        title="Financial Audit Center"
        description="Centralized audit log across all societies. Filter, search, and investigate financial events."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Audit Events" value={stats.totalLogs.toLocaleString()} icon={<History className="h-5 w-5 text-primary" />} />
        <StatCard label="Action Types" value={stats.actions.length} icon={<Shield className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Entity Types" value={stats.entityTypes.length} icon={<FileText className="h-5 w-5 text-amber-500" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search audit logs..."
          filters={[
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
            { key: "action", label: "Action", options: stats.actions.map(a => ({ value: a, label: a })), value: filterAction },
            { key: "entityType", label: "Entity", options: stats.entityTypes.map(e => ({ value: e, label: e })), value: filterEntityType },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No audit logs found"
            emptyIcon={<History className="h-8 w-8" />}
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