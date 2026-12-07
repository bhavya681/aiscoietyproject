import { Suspense } from "react";
import Link from "next/link";
import { RefreshCw, Shield, AlertTriangle, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getReversalsStats() {
  const { default: PaymentAllocation } = await import("@/app/models/PaymentAllocation");
  const { default: Society } = await import("@/app/models/Society");

  const [reversals, societies] = await Promise.all([
    PaymentAllocation.aggregate([
      { $match: { $or: [{ reversedAt: { $ne: null } }, { reversalReference: { $ne: "" } }] } },
      { $group: { _id: null, count: { $sum: 1 }, totalReversedPaise: { $sum: "$totalPaise" } } },
    ]),
    Society.find().select("_id name slug").lean(),
  ]);

  const reversalData = reversals[0] || { count: 0, totalReversedPaise: 0 };

  return {
    totalReversals: reversalData.count,
    totalReversed: formatINRFromPaise(reversalData.totalReversedPaise),
    societies: societies.map(s => ({ value: String(s._id), label: `${s.name} (${s.slug})` })),
  };
}

interface ReversalFilter {
  societyId?: string;
  _id?: string;
  reversedBy?: string;
  reversedAt?: { $gte?: Date; $lte?: Date };
  $or?: Array<{ reversedAt: { $ne: null } } | { reversalReference: { $ne: string } }>;
}

async function getReversalsData(searchParams: URLSearchParams) {
  const { default: PaymentAllocation } = await import("@/app/models/PaymentAllocation");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: User } = await import("@/app/models/User");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const societyId = searchParams.get("society");
  const paymentId = searchParams.get("payment");
  const actorId = searchParams.get("actor");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");
  const allocationId = searchParams.get("allocation");

  const filter: ReversalFilter = {
    $or: [
      { reversedAt: { $ne: null } },
      { reversalReference: { $ne: "" } },
    ],
  };
  if (societyId) filter.societyId = societyId;
  if (allocationId) filter._id = allocationId;
  if (actorId) filter.reversedBy = actorId;
  if (fromDate || toDate) {
    filter.reversedAt = {};
    if (fromDate) filter.reversedAt.$gte = new Date(fromDate);
    if (toDate) filter.reversedAt.$lte = new Date(toDate);
  }

  const skip = (page - 1) * limit;

  const [allocations, total] = await Promise.all([
    PaymentAllocation.find(filter)
      .sort({ reversedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PaymentAllocation.countDocuments(filter),
  ]);

  const societyIds = [...new Set(allocations.map((a) => String(a.societyId)))];
  const paymentIds = [...new Set(allocations.map((a) => String(a.paymentId)))];
  const billIds = [...new Set(allocations.map((a) => String(a.billId)))];
  const userIds = [...new Set(allocations.map((a) => String(a.userId)))];
  const actorIds = [...new Set(allocations.map((a) => String(a.reversedBy)).filter(Boolean))];

  const [societies, payments, bills, users, actors] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
    Payment.find({ _id: { $in: paymentIds } }).select("_id transactionId").lean(),
    Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
    User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
    User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
  ]);

  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
  const paymentMap = new Map(payments.map(p => [String(p._id), p.transactionId]));
  const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
  const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));
  const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

  const data = allocations.map((a) => ({
    _id: String(a._id),
    society: societyMap.get(String(a.societyId)) || { name: "Unknown", slug: "unknown" },
    allocation: {
      _id: String(a._id),
      principal: formatINRFromPaise(a.principalPaise),
      interest: formatINRFromPaise(a.interestPaise),
      total: formatINRFromPaise(a.totalPaise),
    },
    payment: {
      _id: String(a.paymentId),
      transactionId: paymentMap.get(String(a.paymentId)) || "—",
    },
    bill: { _id: String(a.billId), billNumber: billMap.get(String(a.billId)) || "—" },
    user: userMap.get(String(a.userId)) || { name: "Unknown", email: "unknown" },
    reversedAt: a.reversedAt,
    reversalReason: a.reversalReason ?? "",
    reversalReference: a.reversalReference ?? "",
    reversedBy: actorMap.get(String(a.reversedBy)) || { name: "Unknown", email: "unknown" },
    createdAt: a.createdAt,
  }));

  return { data, total, page, limit };
}

export default async function ReversalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, reversalsData] = await Promise.all([
    getReversalsStats(),
    getReversalsData(searchParamsObj),
  ]);

  const { data, total, page, limit } = reversalsData;
  const totalPages = Math.ceil(total / limit);

  const filterSociety = searchParamsObj.get("society") || "";

  type ReversalRow = {
    _id: string;
    society: { name: string; slug: string; _id?: string } | null;
    allocation: { _id: string; principal: string; interest: string; total: string };
    payment: { _id: string; transactionId: string };
    bill: { _id: string; billNumber: string } | null;
    user: { name: string; email: string } | null;
    reversedAt: Date | null;
    reversalReason: string;
    reversalReference: string;
    reversedBy: { name: string; email: string } | null;
    createdAt: Date;
  };

  const columns = [
    { key: "society", header: "Society", mobileLabel: "Society", render: (row: ReversalRow) => row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
        {row.society.name}
      </Link>
    ) : "—" },
    { key: "allocation", header: "Allocation", mobileLabel: "Allocation", render: (row: ReversalRow) => (
      <div>
        <p className="font-mono text-[11px]">{row.allocation._id.slice(-8)}</p>
        <p className="text-[11px] text-muted-foreground">Principal: {row.allocation.principal} · Interest: {row.allocation.interest}</p>
      </div>
    ) },
    { key: "payment", header: "Payment", mobileLabel: "Payment", render: (row: ReversalRow) => (
      <span className="font-mono text-[11px]">{row.payment.transactionId}</span>
    ) },
    { key: "bill", header: "Bill", mobileLabel: "Bill", render: (row: ReversalRow) => row.bill && row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}/financials`} className="font-medium text-foreground hover:underline">
        {row.bill.billNumber}
      </Link>
    ) : "—" },
    { key: "user", header: "Resident", mobileLabel: "Resident", render: (row: ReversalRow) => row.user ? (
      <div>
        <p className="font-medium text-foreground">{row.user.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.user.email}</p>
      </div>
    ) : "—" },
    { key: "reversedAt", header: "Reversed", mobileLabel: "Reversed", render: (row: ReversalRow) => formatDate(row.reversedAt) },
    { key: "reversalReason", header: "Reason", render: (row: ReversalRow) => <span className="max-w-xs truncate">{row.reversalReason}</span>, hidden: true, breakpoint: "md" as const },
    { key: "reversedBy", header: "Reversed By", render: (row: ReversalRow) => row.reversedBy ? (
      <div>
        <p className="font-medium text-foreground">{row.reversedBy.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.reversedBy.email}</p>
      </div>
    ) : "—", hidden: true, breakpoint: "md" as const },
    { key: "actions", header: "Actions", mobileLabel: "View", className: "text-right", render: (row: ReversalRow) => (
      <Link
        href={`/main-admin/reversals/${row._id}`}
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
        title="Payment Reversals"
        description="Monitor all payment reversals across societies."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard label="Total Reversals" value={stats.totalReversals} icon={<RefreshCw className="h-5 w-5 text-primary" />} />
        <StatCard label="Total Reversed" value={stats.totalReversed} tone="warning" icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search reversals..."
          filters={[
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No reversals found"
            emptyIcon={<RefreshCw className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} reversals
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