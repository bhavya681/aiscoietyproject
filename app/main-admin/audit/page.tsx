import { Suspense } from "react";
import Link from "next/link";
import { History, Shield, FileText } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";
import AuditCopyActions from "@/app/components/main-admin/AuditCopyActions";

async function getAuditStats() {
  const { default: AuditLog } = await import("@/app/models/AuditLog");
  const { default: Society } = await import("@/app/models/Society");

  const [logs, societies, actions, entityTypes] = await Promise.all([
    AuditLog.countDocuments().catch(() => 0),
    Society.find().select("_id name slug").lean().catch(() => []),
    AuditLog.distinct("action").catch(() => []),
    AuditLog.distinct("entityType").catch(() => []),
  ]);

  return {
    totalLogs: logs,
    societies: (societies || []).map((s: { _id: unknown; name: string; slug: string }) => ({
      value: String(s._id),
      label: `${s.name} (${s.slug})`,
    })),
    actions: (actions || []).filter(Boolean).sort(),
    entityTypes: (entityTypes || []).filter(Boolean).sort(),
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

  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));
  const societyId = searchParams.get("society") || "";
  const action = searchParams.get("action") || "";
  const entityType = searchParams.get("entityType") || "";
  const actorId = searchParams.get("actor") || "";
  const entityId = searchParams.get("entityId") || "";
  const fromDate = searchParams.get("fromDate") || "";
  const toDate = searchParams.get("toDate") || "";

  const filter: AuditFilter = {};
  if (societyId) filter.societyId = societyId;
  if (action) filter.action = action;
  if (entityType) filter.entityType = entityType;
  if (actorId) filter.actorId = actorId;
  if (entityId) filter.entityId = entityId;
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) {
      const d = new Date(fromDate);
      if (!Number.isNaN(d.getTime())) filter.createdAt.$gte = d;
    }
    if (toDate) {
      const d = new Date(toDate);
      if (!Number.isNaN(d.getTime())) filter.createdAt.$lte = d;
    }
    if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
  }

  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean().catch(() => []),
    AuditLog.countDocuments(filter).catch(() => 0),
  ]);

  const societyIds = [...new Set((logs || []).map((l: any) => String(l.societyId)).filter(Boolean))];
  const actorIds = [...new Set((logs || []).map((l: any) => String(l.actorId)).filter(Boolean))];

  const [societies, actors] = await Promise.all([
    societyIds.length
      ? Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean().catch(() => [])
      : Promise.resolve([]),
    actorIds.length
      ? User.find({ _id: { $in: actorIds } }).select("_id name email").lean().catch(() => [])
      : Promise.resolve([]),
  ]);

  const societyMap = new Map((societies || []).map((s: any) => [String(s._id), { _id: String(s._id), name: s.name, slug: s.slug }]));
  const actorMap = new Map((actors || []).map((u: any) => [String(u._id), { name: u.name, email: u.email }]));

  const data = (logs || []).map((log: any) => ({
    _id: String(log._id),
    society: societyMap.get(String(log.societyId)) || null,
    actor: actorMap.get(String(log.actorId)) || null,
    action: String(log.action || ""),
    entityType: String(log.entityType || ""),
    entityId: String(log.entityId || ""),
    before: log.before ?? null,
    after: log.after ?? null,
    reason: String(log.reason ?? ""),
    requestId: String(log.requestId ?? ""),
    createdAt: log.createdAt ? new Date(log.createdAt) : null,
  }));

  return { data, total, page, limit };
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams || {}).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach((v) => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, auditData] = await Promise.all([
    getAuditStats().catch(() => ({ totalLogs: 0, societies: [], actions: [], entityTypes: [] })),
    getAuditData(searchParamsObj).catch(() => ({ data: [], total: 0, page: 1, limit: 50 })),
  ]);

  const { data, total, page, limit } = auditData;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const filterSociety = searchParamsObj.get("society") || "";
  const filterAction = searchParamsObj.get("action") || "";
  const filterEntityType = searchParamsObj.get("entityType") || "";

  type AuditRow = {
    _id: string;
    society: { _id: string; name: string; slug: string } | null;
    actor: { name: string; email: string } | null;
    action: string;
    entityType: string;
    entityId: string;
    before: unknown;
    after: unknown;
    reason: string;
    requestId: string;
    createdAt: Date | null;
  };

  const columns = [
    {
      key: "society",
      header: "Society",
      mobileLabel: "Society",
      render: (row: AuditRow) =>
        row.society ? (
          <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
            {row.society.name}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      key: "actor",
      header: "Actor",
      mobileLabel: "Actor",
      render: (row: AuditRow) =>
        row.actor ? (
          <div>
            <p className="font-medium text-foreground">{row.actor.name || "Unknown"}</p>
            <p className="text-[11px] text-muted-foreground">{row.actor.email || "—"}</p>
          </div>
        ) : (
          "—"
        ),
    },
    {
      key: "action",
      header: "Action",
      mobileLabel: "Action",
      render: (row: AuditRow) => <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-muted">{row.action || "—"}</span>,
    },
    {
      key: "entityType",
      header: "Entity",
      mobileLabel: "Entity",
      render: (row: AuditRow) => <span className="px-2 py-0.5 rounded bg-muted/50 text-[11px] font-medium">{row.entityType || "—"}</span>,
    },
    { key: "entityId", header: "Entity ID", render: (row: AuditRow) => <span className="font-mono text-[11px]">{row.entityId || "—"}</span>, hidden: true, breakpoint: "md" as const },
    { key: "reason", header: "Reason", render: (row: AuditRow) => <span className="block max-w-xs truncate">{row.reason || "—"}</span>, hidden: true, breakpoint: "lg" as const },
    { key: "createdAt", header: "Timestamp", mobileLabel: "Timestamp", render: (row: AuditRow) => (row.createdAt ? formatDate(row.createdAt) : "—") },
    {
      key: "actions",
      header: "Actions",
      mobileLabel: "Actions",
      className: "text-right",
      render: (row: AuditRow) => <AuditCopyActions before={row.before} after={row.after} />,
    },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = new URLSearchParams({ society: filterSociety, action: filterAction, entityType: filterEntityType }).toString();

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global compliance"
        title="Financial Audit Center"
        description="Centralized audit log across all societies. Filter, search, and investigate financial events."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Total Audit Events" value={stats.totalLogs.toLocaleString()} icon={<History className="h-5 w-5 text-primary" />} />
        <StatCard label="Action Types" value={stats.actions.length} icon={<Shield className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Entity Types" value={stats.entityTypes.length} icon={<FileText className="h-5 w-5 text-amber-500" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search audit logs..."
          filters={[
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
            { key: "action", label: "Action", options: stats.actions.map((a: string) => ({ value: a, label: a })), value: filterAction },
            { key: "entityType", label: "Entity", options: stats.entityTypes.map((e: string) => ({ value: e, label: e })), value: filterEntityType },
          ]}
        />

        <Suspense fallback={<div className="space-y-3 p-5"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable columns={columns} data={data} keyExtractor={(row) => row._id} emptyMessage="No audit logs found" emptyIcon={<History className="h-8 w-8" />} />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">Showing {total === 0 ? 0 : (page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} events</p>
            <div className="flex items-center gap-2">
              <Link href={`?page=${prevPage}&${baseParams}`} className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted">Previous</Link>
              <Link href={`?page=${nextPage}&${baseParams}`} className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted">Next</Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
