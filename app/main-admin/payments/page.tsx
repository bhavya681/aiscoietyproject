import { Suspense } from "react";
import Link from "next/link";
import { CreditCard, Download, RefreshCw, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

interface PaymentStatusStat {
  _id: string;
  count: number;
  amountPaise: number;
}

async function getPaymentsStats() {
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: Society } = await import("@/app/models/Society");

  const [stats, societies] = await Promise.all([
    Payment.aggregate<PaymentStatusStat>([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          amountPaise: { $sum: "$amountPaise" },
        },
      },
    ]),
    Society.find().select("_id name slug").lean(),
  ]);

  const statsMap = stats.reduce((acc, s) => {
    acc[s._id] = { count: s.count, amount: formatINRFromPaise(s.amountPaise) };
    return acc;
  }, {} as Record<string, { count: number; amount: string }>);

  const total = Object.values(statsMap).reduce((sum, s) => sum + s.count, 0);
  const successful = statsMap.success?.count || 0;
  const successRate = total > 0 ? Math.round((successful / total) * 10000) / 100 : 0;

  return {
    total,
    successful,
    failed: statsMap.failed?.count || 0,
    pending: statsMap.pending?.count || 0,
    reversed: statsMap.reversed?.count || 0,
    successRate,
    totalAmount: statsMap.success?.amount || "₹0",
    societies: societies.map(s => ({ value: String(s._id), label: `${s.name} (${s.slug})` })),
  };
}

interface PaymentFilter {
  societyId?: string;
  userId?: string;
  status?: string;
  paymentMethod?: string;
  $or?: Array<{ billNumber: { $regex: string; $options: string } } | { transactionId: { $regex: string; $options: string } }>;
  transactionId?: { $regex: string; $options: string };
  createdAt?: { $gte?: Date; $lte?: Date };
  amountPaise?: { $gte?: number; $lte?: number };
}

async function getPaymentsData(searchParams: URLSearchParams) {
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const societyId = searchParams.get("society");
  const userId = searchParams.get("user");
  const status = searchParams.get("status");
  const paymentMethod = searchParams.get("paymentMethod");
  const reference = searchParams.get("reference");
  const transactionId = searchParams.get("transactionId");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");
  const minAmount = searchParams.get("minAmount");
  const maxAmount = searchParams.get("maxAmount");

  const filter: PaymentFilter = {};
  if (societyId) filter.societyId = societyId;
  if (userId) filter.userId = userId;
  if (status) filter.status = status;
  if (paymentMethod) filter.paymentMethod = paymentMethod;
  if (reference) filter.$or = [
    { billNumber: { $regex: reference, $options: "i" } },
    { transactionId: { $regex: reference, $options: "i" } },
  ];
  if (transactionId) filter.transactionId = { $regex: transactionId, $options: "i" };
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(fromDate);
    if (toDate) filter.createdAt.$lte = new Date(toDate);
  }
  if (minAmount || maxAmount) {
    filter.amountPaise = {};
    if (minAmount) filter.amountPaise.$gte = Math.round(parseFloat(minAmount) * 100);
    if (maxAmount) filter.amountPaise.$lte = Math.round(parseFloat(maxAmount) * 100);
  }

  const skip = (page - 1) * limit;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  const societyIds = [...new Set(payments.map((p) => String(p.societyId)).filter(Boolean))];
  const userIds = [...new Set(payments.map((p) => String(p.userId)))];
  const billIds = [...new Set(payments.map((p) => String(p.billId)).filter(Boolean))];

  const [societies, members, bills, users] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
    Membership.find({ userId: { $in: userIds }, societyId: { $in: societyIds } }).select("userId societyId flat").lean(),
    Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
    User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
  ]);

  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
  const flatMap = new Map(members.map(m => [`${m.societyId}:${m.userId}`, m.flat]));
  const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
  const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));

  const data = payments.map((payment) => {
    const society = payment.societyId ? societyMap.get(String(payment.societyId)) : null;
    const user = userMap.get(String(payment.userId));
    const flat = payment.societyId ? flatMap.get(`${payment.societyId}:${payment.userId}`) : "—";
    const billNumber = payment.billId ? billMap.get(String(payment.billId)) || "—" : "Legacy";

    return {
      _id: String(payment._id),
      society: society ? { _id: String(payment.societyId), name: society.name, slug: society.slug } : null,
      user: user ? { _id: String(payment.userId), name: user.name, email: user.email } : null,
      flat,
      amount: formatINRFromPaise(payment.amountPaise),
      amountPaise: payment.amountPaise,
      paymentMethod: payment.paymentMethod,
      verificationStatus: payment.verificationStatus,
      transactionId: payment.transactionId,
      billNumber,
      status: payment.status,
      reversed: !!payment.reversedAt,
      reversedAt: payment.reversedAt,
      reversalReason: payment.reversalReason ?? "",
      createdAt: payment.createdAt,
      paymentDate: payment.paymentDate,
    };
  });

  return { data, total, page, limit };
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, paymentsData] = await Promise.all([
    getPaymentsStats(),
    getPaymentsData(searchParamsObj),
  ]);

  const { data, total, page, limit } = paymentsData;
  const totalPages = Math.ceil(total / limit);

  const search = searchParamsObj.get("reference") || "";
  const filterStatus = searchParamsObj.get("status") || "";
  const filterSociety = searchParamsObj.get("society") || "";
  const filterMethod = searchParamsObj.get("paymentMethod") || "";

  type PaymentRow = {
    _id: string;
    society: { _id: string; name: string; slug: string } | null;
    user: { _id: string; name: string; email: string } | null;
    flat: string;
    amount: string;
    amountPaise: number;
    paymentMethod: string;
    verificationStatus: string;
    transactionId: string;
    billNumber: string;
    status: string;
    reversed: boolean;
    reversedAt: Date | null;
    reversalReason: string;
    createdAt: Date;
    paymentDate: Date;
  };

  const columns = [
    { key: "society", header: "Society", mobileLabel: "Society", render: (row: PaymentRow) => row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
        {row.society.name}
      </Link>
    ) : "—" },
    { key: "user", header: "Resident", mobileLabel: "Resident", render: (row: PaymentRow) => row.user ? (
      <div>
        <p className="font-medium text-foreground">{row.user.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.user.email}</p>
      </div>
    ) : "—" },
    { key: "flat", header: "Flat", hidden: true, breakpoint: "md" as const },
    { key: "amount", header: "Amount", mobileLabel: "Amount", render: (row: PaymentRow) => <span className="font-medium tabular-nums">{row.amount}</span> },
    { key: "paymentMethod", header: "Method", hidden: true, breakpoint: "lg" as const },
    { key: "verificationStatus", header: "Verification", mobileLabel: "Verification", render: (row: PaymentRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.verificationStatus === "verified" ? "bg-emerald-100 text-emerald-800" :
        row.verificationStatus === "rejected" ? "bg-destructive-100 text-destructive-800" :
        "bg-amber-100 text-amber-800"
      }`}>
        {row.verificationStatus}
      </span>
    ) },
    { key: "billNumber", header: "Bill", hidden: true, breakpoint: "lg" as const },
    { key: "status", header: "Status", mobileLabel: "Status", render: (row: PaymentRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.status === "success" ? "bg-emerald-100 text-emerald-800" :
        row.status === "failed" ? "bg-destructive-100 text-destructive-800" :
        row.status === "reversed" ? "bg-muted text-muted-foreground" :
        "bg-amber-100 text-amber-800"
      }`}>
        {row.status}
      </span>
    ) },
    { key: "createdAt", header: "Date", mobileLabel: "Date", render: (row: PaymentRow) => formatDate(row.createdAt) },
    { key: "actions", header: "Actions", mobileLabel: "View", className: "text-right", render: (row: PaymentRow) => (
      <Link
        href={`/main-admin/payments/${row._id}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
      >
        View <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    ) },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `reference=${search}&status=${filterStatus}&society=${filterSociety}&paymentMethod=${filterMethod}`;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global financial oversight"
        title="Payments"
        description="Monitor and investigate payments across all societies."
        action={
          <div className="flex items-center gap-2">
            <button className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
              <Download className="h-3.5 w-3.5" />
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
        <StatCard label="Total Payments" value={stats.total} detail={`Success rate: ${stats.successRate}%`} icon={<CreditCard className="h-5 w-5 text-primary" />} />
        <StatCard label="Successful" value={stats.successful} detail={stats.totalAmount} tone="success" icon={<CreditCard className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Failed" value={stats.failed} tone="danger" icon={<CreditCard className="h-5 w-5 text-destructive" />} />
        <StatCard label="Pending" value={stats.pending} tone="warning" icon={<CreditCard className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Reversed" value={stats.reversed} icon={<CreditCard className="h-5 w-5 text-muted-foreground" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search by reference, transaction ID..."
          searchValue={search}
          filters={[
            { key: "status", label: "Status", options: [
              { value: "", label: "All" },
              { value: "success", label: "Success" },
              { value: "failed", label: "Failed" },
              { value: "pending", label: "Pending" },
              { value: "reversed", label: "Reversed" },
            ], value: filterStatus },
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
            { key: "paymentMethod", label: "Method", options: [
              { value: "", label: "All" },
              { value: "upi", label: "UPI" },
              { value: "bank_transfer", label: "Bank Transfer" },
              { value: "cash", label: "Cash" },
              { value: "cheque", label: "Cheque" },
              { value: "other", label: "Other" },
            ], value: filterMethod },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No payments found"
            emptyIcon={<CreditCard className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} payments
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