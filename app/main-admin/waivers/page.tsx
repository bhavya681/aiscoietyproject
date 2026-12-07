import { Suspense } from "react";
import Link from "next/link";
import { FileText, Shield, AlertTriangle, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getWaiversStats() {
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: Society } = await import("@/app/models/Society");

  const [waivers, societies] = await Promise.all([
    InterestWaiver.aggregate([
      { $group: { _id: null, count: { $sum: 1 }, totalWaivedPaise: { $sum: "$amountPaise" } } },
    ]),
    Society.find().select("_id name slug").lean(),
  ]);

  const waiverData = waivers[0] || { count: 0, totalWaivedPaise: 0 };

  return {
    totalWaivers: waiverData.count,
    totalWaived: formatINRFromPaise(waiverData.totalWaivedPaise),
    societies: societies.map(s => ({ value: String(s._id), label: `${s.name} (${s.slug})` })),
  };
}

interface WaiverFilter {
  societyId?: string;
  actorId?: string;
  createdAt?: { $gte?: Date; $lte?: Date };
}

async function getWaiversData(searchParams: URLSearchParams) {
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: User } = await import("@/app/models/User");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const societyId = searchParams.get("society");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");
  const actorId = searchParams.get("actor");

  const filter: WaiverFilter = {};
  if (societyId) filter.societyId = societyId;
  if (actorId) filter.actorId = actorId;
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(fromDate);
    if (toDate) filter.createdAt.$lte = new Date(toDate);
  }

  const skip = (page - 1) * limit;

  const [waivers, total] = await Promise.all([
    InterestWaiver.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    InterestWaiver.countDocuments(filter),
  ]);

  const societyIds = [...new Set(waivers.map((w) => String(w.societyId)))];
  const billIds = [...new Set(waivers.map((w) => String(w.billId)))];
  const userIds = [...new Set(waivers.map((w) => String(w.userId)))];
  const calculationIds = [...new Set(waivers.map((w) => String(w.calculationId)).filter(Boolean))];
  const actorIds = [...new Set(waivers.map((w) => String(w.actorId)))];

  const [societies, bills, users, calculations, actors] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
    Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
    User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
    InterestCalculation.find({ _id: { $in: calculationIds } }).select("_id calculationReference").lean(),
    User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
  ]);

  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
  const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
  const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));
  const calcMap = new Map(calculations.map(c => [String(c._id), c.calculationReference]));
  const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

  const data = waivers.map((w) => ({
    _id: String(w._id),
    society: societyMap.get(String(w.societyId)) || { name: "Unknown", slug: "unknown" },
    bill: { _id: String(w.billId), billNumber: billMap.get(String(w.billId)) || "—" },
    user: userMap.get(String(w.userId)) || { name: "Unknown", email: "unknown" },
    calculation: w.calculationId ? { _id: String(w.calculationId), reference: calcMap.get(String(w.calculationId)) || "—" } : null,
    amount: formatINRFromPaise(w.amountPaise),
    amountPaise: w.amountPaise,
    reason: w.reason ?? "",
    waiverReference: w.waiverReference ?? "",
    actor: actorMap.get(String(w.actorId)) || { name: "Unknown", email: "unknown" },
    requestId: w.requestId ?? "",
    createdAt: w.createdAt,
  }));

  return { data, total, page, limit };
}

export default async function WaiversPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, waiversData] = await Promise.all([
    getWaiversStats(),
    getWaiversData(searchParamsObj),
  ]);

  const { data, total, page, limit } = waiversData;
  const totalPages = Math.ceil(total / limit);

  const filterSociety = searchParamsObj.get("society") || "";

  type WaiverRow = {
    _id: string;
    society: { name: string; slug: string; _id?: string } | null;
    bill: { _id: string; billNumber: string } | null;
    user: { name: string; email: string } | null;
    calculation: { _id: string; reference: string } | null;
    amount: string;
    amountPaise: number;
    reason: string;
    waiverReference: string;
    actor: { name: string; email: string } | null;
    requestId: string;
    createdAt: Date;
  };

  const columns = [
    { key: "society", header: "Society", mobileLabel: "Society", render: (row: WaiverRow) => row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
        {row.society.name}
      </Link>
    ) : "—" },
    { key: "bill", header: "Bill", mobileLabel: "Bill", render: (row: WaiverRow) => row.bill && row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}/financials`} className="font-medium text-foreground hover:underline">
        {row.bill.billNumber}
      </Link>
    ) : "—" },
    { key: "user", header: "Resident", mobileLabel: "Resident", render: (row: WaiverRow) => row.user ? (
      <div>
        <p className="font-medium text-foreground">{row.user.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.user.email}</p>
      </div>
    ) : "—" },
    { key: "calculation", header: "Calculation", render: (row: WaiverRow) => row.calculation ? (
      <span className="font-mono text-[11px] text-muted-foreground">{row.calculation.reference}</span>
    ) : "—", hidden: true, breakpoint: "md" as const },
    { key: "amount", header: "Amount", mobileLabel: "Amount", render: (row: WaiverRow) => <span className="font-medium tabular-nums text-destructive">{row.amount}</span> },
    { key: "reason", header: "Reason", mobileLabel: "Reason", render: (row: WaiverRow) => <span className="max-w-xs truncate">{row.reason}</span> },
    { key: "actor", header: "Approved By", render: (row: WaiverRow) => row.actor ? (
      <div>
        <p className="font-medium text-foreground">{row.actor.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.actor.email}</p>
      </div>
    ) : "—", hidden: true, breakpoint: "md" as const },
    { key: "createdAt", header: "Date", mobileLabel: "Date", render: (row: WaiverRow) => formatDate(row.createdAt) },
    { key: "actions", header: "Actions", mobileLabel: "View", className: "text-right", render: (row: WaiverRow) => (
      <Link
        href={`/main-admin/waivers/${row._id}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
      >
        View <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    ) },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `society=${filterSociety}`;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global financial oversight"
        title="Interest Waivers"
        description="Monitor all interest waivers across societies."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard label="Total Waivers" value={stats.totalWaivers} icon={<FileText className="h-5 w-5 text-primary" />} />
        <StatCard label="Total Waived" value={stats.totalWaived} tone="warning" icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search waivers..."
          filters={[
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No waivers found"
            emptyIcon={<FileText className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} waivers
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