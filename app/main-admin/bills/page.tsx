import { Suspense } from "react";
import Link from "next/link";
import { FileText, RefreshCw, ChevronRight, DollarSign } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

interface BillRow {
  _id: string;
  billNumber: string;
  society: { _id: string; name: string; slug: string } | null;
  user: { _id: string; name: string; email: string } | null;
  flat: string;
  billingPeriod: string;
  financialYear: string;
  amount: string;
  principalPaise: number;
  outstandingPaise: number;
  interestPaise: number;
  penaltyPaise: number;
  totalPayablePaise: number;
  status: string;
  paymentStatus: string;
  dueDate: Date;
  createdAt: Date;
}

async function getBillsStats() {
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Society } = await import("@/app/models/Society");

  const [stats, societies] = await Promise.all([
    Bill.aggregate<{ _id: string; count: number; amountPaise: number; outstandingPaise: number }>([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          amountPaise: { $sum: "$totalPayablePaise" },
          outstandingPaise: { $sum: "$outstandingPaise" },
        },
      },
    ]),
    Society.find().select("_id name slug").lean(),
  ]);

  const statsMap = stats.reduce((acc, s) => {
    acc[s._id] = { count: s.count, amount: s.amountPaise, outstanding: s.outstandingPaise };
    return acc;
  }, {} as Record<string, { count: number; amount: number; outstanding: number }>);

  const total = Object.values(statsMap).reduce((sum, s) => sum + s.count, 0);
  const totalAmount = Object.values(statsMap).reduce((sum, s) => sum + s.amount, 0);
  const totalOutstanding = Object.values(statsMap).reduce((sum, s) => sum + s.outstanding, 0);

  return {
    total,
    issued: statsMap.issued?.count || 0,
    paid: statsMap.paid?.count || 0,
    overdue: statsMap.overdue?.count || 0,
    partiallyPaid: statsMap.partially_paid?.count || 0,
    draft: statsMap.draft?.count || 0,
    cancelled: statsMap.cancelled?.count || 0,
    totalAmount: formatINRFromPaise(totalAmount),
    totalOutstanding: formatINRFromPaise(totalOutstanding),
    societies: societies.map(s => ({ value: String(s._id), label: `${s.name} (${s.slug})` })),
  };
}

async function getBillsData(searchParams: URLSearchParams) {
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: User } = await import("@/app/models/User");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const societyId = searchParams.get("society");
  const status = searchParams.get("status");
  const reference = searchParams.get("reference");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");

  const filter: Record<string, unknown> = {};
  if (societyId) filter.societyId = societyId;
  if (status) filter.status = status;
  if (reference) filter.billNumber = { $regex: reference, $options: "i" };
  const dueDateFilter: Record<string, unknown> = {};
  if (fromDate) dueDateFilter.$gte = new Date(fromDate);
  if (toDate) dueDateFilter.$lte = new Date(toDate);
  if (fromDate || toDate) filter.dueDate = dueDateFilter;

  const skip = (page - 1) * limit;

  const [bills, total] = await Promise.all([
    Bill.find(filter)
      .sort({ dueDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Bill.countDocuments(filter),
  ]);

  const societyIds = [...new Set(bills.map((b) => String(b.societyId)).filter(Boolean))];
  const userIds = [...new Set(bills.map((b) => b.userId).filter(Boolean))];

  const [societies, memberships, users] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
    Membership.find({ userId: { $in: userIds }, societyId: { $in: societyIds } }).select("userId societyId flat").lean(),
    User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
  ]);

  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
  const flatMap = new Map(memberships.map(m => [`${m.societyId}:${m.userId}`, m.flat]));
  const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));

  const data = bills.map((bill) => {
    const society = bill.societyId ? societyMap.get(String(bill.societyId)) : null;
    const user = userMap.get(String(bill.userId));
    const flat = bill.societyId ? flatMap.get(`${bill.societyId}:${bill.userId}`) : "—";

    return {
      _id: String(bill._id),
      billNumber: bill.billNumber,
      society: society ? { _id: String(bill.societyId), name: society.name, slug: society.slug } : null,
      user: user ? { _id: String(bill.userId), name: user.name, email: user.email } : null,
      flat,
      billingPeriod: bill.billingPeriod,
      financialYear: bill.financialYear,
      amount: formatINRFromPaise(bill.principalPaise),
      principalPaise: bill.principalPaise,
      outstandingPaise: bill.outstandingPaise,
      interestPaise: bill.interestPaise,
      penaltyPaise: bill.penaltyPaise,
      totalPayablePaise: bill.totalPayablePaise,
      status: bill.status,
      paymentStatus: bill.paymentStatus,
      dueDate: bill.dueDate,
      createdAt: bill.createdAt,
    };
  });

  return { data, total, page, limit };
}

export default async function BillsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, billsData] = await Promise.all([
    getBillsStats(),
    getBillsData(searchParamsObj),
  ]);

  const { data, total, page, limit } = billsData;
  const totalPages = Math.ceil(total / limit);

  const search = searchParamsObj.get("reference") || "";
  const filterStatus = searchParamsObj.get("status") || "";
  const filterSociety = searchParamsObj.get("society") || "";

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `reference=${search}&status=${filterStatus}&society=${filterSociety}`;

  const columns = [
    { key: "billNumber", header: "Bill Number", mobileLabel: "Bill", render: (row: BillRow) => (
      <Link href={`/main-admin/bills/${row._id}`} className="font-medium text-foreground hover:underline">
        {row.billNumber}
      </Link>
    ) },
    { key: "society", header: "Society", mobileLabel: "Society", render: (row: BillRow) => row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
        {row.society.name}
      </Link>
    ) : "—" },
    { key: "user", header: "Resident", mobileLabel: "Resident", render: (row: BillRow) => row.user ? (
      <div>
        <p className="font-medium text-foreground">{row.user.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.user.email}</p>
      </div>
    ) : "—" },
    { key: "flat", header: "Flat", hidden: true, breakpoint: "md" as const },
    { key: "billingPeriod", header: "Period", mobileLabel: "Period" },
    { key: "amount", header: "Amount", mobileLabel: "Amount", render: (row: BillRow) => <span className="font-medium tabular-nums">{row.amount}</span> },
    { key: "outstandingPaise", header: "Outstanding", mobileLabel: "Due", render: (row: BillRow) => <span className="font-medium tabular-nums">{formatINRFromPaise(row.outstandingPaise)}</span> },
    { key: "status", header: "Status", mobileLabel: "Status", render: (row: BillRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.status === "paid" ? "bg-emerald-100 text-emerald-800" :
        row.status === "overdue" ? "bg-destructive-100 text-destructive-800" :
        row.status === "partially_paid" ? "bg-amber-100 text-amber-800" :
        row.status === "draft" ? "bg-muted text-muted-foreground" :
        row.status === "cancelled" ? "bg-muted text-muted-foreground" :
        "bg-blue-100 text-blue-800"
      }`}>
        {row.status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}
      </span>
    ) },
    { key: "dueDate", header: "Due Date", mobileLabel: "Due", render: (row: BillRow) => formatDate(row.dueDate) },
    { key: "actions", header: "Actions", mobileLabel: "Edit", className: "text-right", render: (row: BillRow) => (
      <Link
        href={`/main-admin/bills/${row._id}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
      >
        Edit <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    ) },
  ];

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global billing oversight"
        title="Bills"
        description="View and update bills across all societies."
        action={
          <div className="flex items-center gap-2">
            <button className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
              <FileText className="h-3.5 w-3.5" />
              Export
            </button>
            <button className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total Bills" value={stats.total} icon={<DollarSign className="h-5 w-5 text-primary" />} />
        <StatCard label="Issued" value={stats.issued} detail={stats.totalAmount} tone="success" icon={<FileText className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Paid" value={stats.paid} detail={stats.totalOutstanding} tone="success" icon={<DollarSign className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Overdue" value={stats.overdue} tone="danger" icon={<DollarSign className="h-5 w-5 text-destructive" />} />
        <StatCard label="Partially Paid" value={stats.partiallyPaid} tone="warning" icon={<DollarSign className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Cancelled" value={stats.cancelled} icon={<DollarSign className="h-5 w-5 text-muted-foreground" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search by bill number..."
          searchValue={search}
          filters={[
            { key: "status", label: "Status", options: [
              { value: "", label: "All" },
              { value: "draft", label: "Draft" },
              { value: "issued", label: "Issued" },
              { value: "partially_paid", label: "Partially Paid" },
              { value: "paid", label: "Paid" },
              { value: "overdue", label: "Overdue" },
              { value: "cancelled", label: "Cancelled" },
            ], value: filterStatus },
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No bills found"
            emptyIcon={<FileText className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} bills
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
