import { Suspense } from "react";
import Link from "next/link";
import { DollarSign, Shield, AlertTriangle, TrendingUp, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getInterestStats() {
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: Society } = await import("@/app/models/Society");

  const [globalInterest, activeCalcs, waivers, societies] = await Promise.all([
    Bill.aggregate([
      {
        $group: {
          _id: null,
          totalInterestPaise: { $sum: "$interestPaise" },
          paidInterestPaise: { $sum: "$paidInterestPaise" },
          waivedInterestPaise: { $sum: "$waivedInterestPaise" },
        },
      },
    ]),
    InterestCalculation.countDocuments({ status: "active" }),
    InterestWaiver.aggregate([
      { $group: { _id: null, count: { $sum: 1 }, totalWaivedPaise: { $sum: "$amountPaise" } } },
    ]),
    Society.find().select("_id name slug").lean(),
  ]);

  const interest = globalInterest[0] || { totalInterestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0 };
  const interestDuePaise = Math.max(0, interest.totalInterestPaise - interest.paidInterestPaise - interest.waivedInterestPaise);
  const waiverData = waivers[0] || { count: 0, totalWaivedPaise: 0 };

  return {
    totalInterest: formatINRFromPaise(interest.totalInterestPaise),
    interestPaid: formatINRFromPaise(interest.paidInterestPaise),
    interestWaived: formatINRFromPaise(interest.waivedInterestPaise),
    interestDue: formatINRFromPaise(interestDuePaise),
    activeCalculations: activeCalcs,
    totalWaivers: waiverData.count,
    totalWaived: formatINRFromPaise(waiverData.totalWaivedPaise),
    societies: societies.map(s => ({ value: String(s._id), label: `${s.name} (${s.slug})` })),
  };
}

interface InterestCalculationFilter {
  status: string;
  societyId?: string;
  calculationTimestamp?: { $gte?: Date; $lte?: Date };
}

async function getCalculationsData(searchParams: URLSearchParams) {
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: User } = await import("@/app/models/User");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const societyId = searchParams.get("society");
  const status = searchParams.get("status");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");

  const filter: InterestCalculationFilter = { status: "active" };
  if (societyId) filter.societyId = societyId;
  if (status) filter.status = status;
  if (fromDate || toDate) {
    filter.calculationTimestamp = {};
    if (fromDate) filter.calculationTimestamp.$gte = new Date(fromDate);
    if (toDate) filter.calculationTimestamp.$lte = new Date(toDate);
  }

  const skip = (page - 1) * limit;

  const [calculations, total] = await Promise.all([
    InterestCalculation.find(filter)
      .sort({ calculationTimestamp: -1 })
      .skip(skip)
      .limit(limit)
      .select("societyId billId userId calculationReference periodStart periodEnd asOfDate interestPaise formulaVersion status actorId reason requestId calculationTimestamp createdAt")
      .lean(),
    InterestCalculation.countDocuments(filter),
  ]);

  const societyIds = [...new Set(calculations.map((c) => String(c.societyId)))];
  const billIds = [...new Set(calculations.map((c) => String(c.billId)))];
  const userIds = [...new Set(calculations.map((c) => String(c.userId)))];
  const actorIds = [...new Set(calculations.map((c) => String(c.actorId)))];

  const [societies, bills, users, actors] = await Promise.all([
    Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
    Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
    User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
    User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
  ]);

  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
  const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
  const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));
  const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

  const data = calculations.map((c) => ({
    _id: String(c._id),
    society: societyMap.get(String(c.societyId)) || { name: "Unknown", slug: "unknown" },
    bill: { _id: String(c.billId), billNumber: billMap.get(String(c.billId)) || "—" },
    user: userMap.get(String(c.userId)) || { name: "Unknown", email: "unknown" },
    calculationReference: c.calculationReference,
    periodStart: c.periodStart,
    periodEnd: c.periodEnd,
    asOfDate: c.asOfDate,
    interestGenerated: formatINRFromPaise(c.interestPaise),
    formulaVersion: c.formulaVersion,
    status: c.status,
    actor: actorMap.get(String(c.actorId)) || { name: "Unknown", email: "unknown" },
    reason: c.reason ?? "",
    calculationTimestamp: c.calculationTimestamp,
    createdAt: c.createdAt,
  }));

  return { data, total, page, limit };
}

export default async function InterestPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, calcsData] = await Promise.all([
    getInterestStats(),
    getCalculationsData(searchParamsObj),
  ]);

  const { data, total, page, limit } = calcsData;
  const totalPages = Math.ceil(total / limit);

  const filterSociety = searchParamsObj.get("society") || "";
  const filterStatus = searchParamsObj.get("status") || "";

  type InterestRow = {
    _id: string;
    society: { name: string; slug: string; _id?: string } | null;
    bill: { _id: string; billNumber: string } | null;
    user: { name: string; email: string } | null;
    calculationReference: string;
    periodStart: string;
    periodEnd: string;
    asOfDate: string;
    interestGenerated: string;
    formulaVersion: string;
    status: string;
    actor: { name: string; email: string } | null;
    reason: string;
    calculationTimestamp: Date;
    createdAt: Date;
  };

  const columns = [
    { key: "society", header: "Society", render: (row: InterestRow) => row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}`} className="font-medium text-foreground hover:underline">
        {row.society.name}
      </Link>
    ) : "—" },
    { key: "bill", header: "Bill", render: (row: InterestRow) => row.bill && row.society ? (
      <Link href={`/main-admin/societies/${row.society._id}/financials`} className="font-medium text-foreground hover:underline">
        {row.bill.billNumber}
      </Link>
    ) : "—" },
    { key: "user", header: "Resident", render: (row: InterestRow) => row.user ? (
      <div>
        <p className="font-medium text-foreground">{row.user.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.user.email}</p>
      </div>
    ) : "—" },
    { key: "calculationReference", header: "Reference", hidden: true, breakpoint: "md" as const },
    { key: "period", header: "Period", render: (row: InterestRow) => `${row.periodStart} → ${row.periodEnd}`, hidden: true, breakpoint: "lg" as const },
    { key: "asOfDate", header: "As of", hidden: true, breakpoint: "lg" as const },
    { key: "interestGenerated", header: "Interest", render: (row: InterestRow) => <span className="font-medium tabular-nums">{row.interestGenerated}</span> },
    { key: "formulaVersion", header: "Formula", hidden: true, breakpoint: "xl" as const },
    { key: "actor", header: "Calculated By", render: (row: InterestRow) => row.actor ? (
      <div>
        <p className="font-medium text-foreground">{row.actor.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.actor.email}</p>
      </div>
    ) : "—", hidden: true, breakpoint: "md" as const },
    { key: "calculationTimestamp", header: "Calculated", render: (row: InterestRow) => formatDate(row.calculationTimestamp) },
    { key: "actions", header: "Actions", className: "text-right", render: (row: InterestRow) => (
      <Link
        href={`/main-admin/interest/${row._id}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
      >
        View <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    ) },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `society=${filterSociety}&status=${filterStatus}`;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global financial oversight"
        title="Interest Monitoring"
        description="Track interest calculations, outstanding interest, and waivers across all societies."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total Interest Generated" value={stats.totalInterest} icon={<DollarSign className="h-5 w-5 text-primary" />} />
        <StatCard label="Interest Paid" value={stats.interestPaid} tone="success" icon={<DollarSign className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Interest Waived" value={stats.interestWaived} tone="warning" icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Interest Outstanding" value={stats.interestDue} detail="Requires collection" icon={<DollarSign className="h-5 w-5 text-destructive" />} />
        <StatCard label="Active Calculations" value={stats.activeCalculations} icon={<Shield className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Total Waivers" value={stats.totalWaivers} detail={stats.totalWaived} icon={<TrendingUp className="h-5 w-5 text-indigo-500" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search calculations..."
          filters={[
            { key: "society", label: "Society", options: stats.societies, value: filterSociety },
            { key: "status", label: "Status", options: [
              { value: "", label: "All" },
              { value: "active", label: "Active" },
              { value: "superseded", label: "Superseded" },
            ], value: filterStatus },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No interest calculations found"
            emptyIcon={<DollarSign className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} calculations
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