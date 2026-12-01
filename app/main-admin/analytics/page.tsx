import Link from "next/link";
import { TrendingUp, TrendingDown, DollarSign, CreditCard, AlertTriangle } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";

interface PaymentStatusStat {
  _id: string;
  count: number;
  amountPaise: number;
}

async function getAnalyticsData(searchParams: URLSearchParams) {
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: Membership } = await import("@/app/models/Membership");

  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");
  const societyId = searchParams.get("society");

  const dateFilter: Record<string, unknown> = {};
  if (fromDate) dateFilter.$gte = new Date(fromDate);
  if (toDate) dateFilter.$lte = new Date(toDate);

  const societyFilter = societyId ? { societyId } : {};

  const [
    societyGrowth,
    userGrowth,
    collectionEfficiency,
    paymentSuccessRate,
    overdueRatio,
    interestTrends,
    waiverTrends,
    reversalTrends,
    societyComparison,
  ] = await Promise.all([
    Society.aggregate([
      { $match: { createdAt: { ...dateFilter, ...societyFilter } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    User.aggregate([
      { $match: { createdAt: { ...dateFilter } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Bill.aggregate([
      { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
      { $group: { _id: null, totalBilledPaise: { $sum: { $add: ["$principalPaise", "$interestPaise"] } }, totalCollectedPaise: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise"] } }, totalOutstandingPaise: { $sum: "$outstandingPaise" } } },
    ]),
    Payment.aggregate<PaymentStatusStat>([
      { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
      { $group: { _id: "$status", count: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
    ]),
    Bill.aggregate([
      { $match: { ...societyFilter, status: { $in: ["issued", "partially_paid", "overdue"] } } },
      { $group: { _id: null, overdueCount: { $sum: { $cond: [{ $eq: ["$status", "overdue"] }, 1, 0] } }, totalCount: { $sum: 1 }, overdueAmountPaise: { $sum: { $cond: [{ $eq: ["$status", "overdue"] }, "$outstandingPaise", 0] } }, totalOutstandingPaise: { $sum: "$outstandingPaise" } } },
    ]),
    InterestCalculation.aggregate([
      { $match: { ...societyFilter, status: "active", calculationTimestamp: { ...dateFilter } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$calculationTimestamp" } }, count: { $sum: 1 }, totalInterestPaise: { $sum: "$interestPaise" } } },
      { $sort: { _id: 1 } },
    ]),
    InterestWaiver.aggregate([
      { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 }, totalWaivedPaise: { $sum: "$amountPaise" } } },
      { $sort: { _id: 1 } },
    ]),
    Payment.aggregate([
      { $match: { ...societyFilter, reversedAt: { ...dateFilter, $ne: null } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$reversedAt" } }, count: { $sum: 1 }, totalReversedPaise: { $sum: "$amountPaise" } } },
      { $sort: { _id: 1 } },
    ]),
    Society.aggregate([
      { $match: societyFilter },
      {
        $lookup: {
          from: "memberships",
          localField: "_id",
          foreignField: "societyId",
          as: "memberships",
          pipeline: [{ $match: { status: "active" } }],
        },
      },
      {
        $lookup: {
          from: "bills",
          localField: "_id",
          foreignField: "societyId",
          as: "bills",
          pipeline: [
            { $match: { createdAt: { ...dateFilter } } },
            { $group: { _id: null, total: { $sum: 1 }, collected: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise"] } }, outstanding: { $sum: "$outstandingPaise" } } },
          ],
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          slug: 1,
          memberCount: { $size: "$memberships" },
          billCount: { $size: "$bills" },
          collected: { $arrayElemAt: ["$bills.collected", 0] },
          outstanding: { $arrayElemAt: ["$bills.outstanding", 0] },
        },
      },
      { $sort: { memberCount: -1 } },
      { $limit: 20 },
    ]),
  ]);

  const collection = collectionEfficiency[0] || { totalBilledPaise: 0, totalCollectedPaise: 0, totalOutstandingPaise: 0 };
  const collectionRate = collection.totalBilledPaise > 0
    ? Math.round((collection.totalCollectedPaise / collection.totalBilledPaise) * 10000) / 100
    : 0;

  const paymentStats = paymentSuccessRate.reduce((acc, p: PaymentStatusStat) => {
    acc[p._id] = { count: p.count, amount: formatINRFromPaise(p.amountPaise) };
    return acc;
  }, {} as Record<string, { count: number; amount: string }>);

  const totalPayments = Object.values(paymentStats).reduce((sum, p) => sum + p.count, 0);
  const successfulPayments = paymentStats.success?.count || 0;
  const successRate = totalPayments > 0 ? Math.round((successfulPayments / totalPayments) * 10000) / 100 : 0;

  const overdue = overdueRatio[0] || { overdueCount: 0, totalCount: 0, overdueAmountPaise: 0, totalOutstandingPaise: 0 };
  const overduePercentage = overdue.totalCount > 0 ? Math.round((overdue.overdueCount / overdue.totalCount) * 10000) / 100 : 0;

  return {
    societyGrowth: societyGrowth.map(s => ({ month: s._id, count: s.count })),
    userGrowth: userGrowth.map(u => ({ month: u._id, count: u.count })),
    collectionEfficiency: {
      totalBilled: formatINRFromPaise(collection.totalBilledPaise),
      totalCollected: formatINRFromPaise(collection.totalCollectedPaise),
      totalOutstanding: formatINRFromPaise(collection.totalOutstandingPaise),
      collectionRate: `${collectionRate}%`,
    },
    paymentSuccessRate: {
      total: totalPayments,
      successful: successfulPayments,
      failed: paymentStats.failed?.count || 0,
      pending: paymentStats.pending?.count || 0,
      reversed: paymentStats.reversed?.count || 0,
      successRate: `${successRate}%`,
    },
    overdueRatio: {
      overdueCount: overdue.overdueCount,
      totalCount: overdue.totalCount,
      overdueAmount: formatINRFromPaise(overdue.overdueAmountPaise),
      totalOutstanding: formatINRFromPaise(overdue.totalOutstandingPaise),
      overduePercentage: `${overduePercentage}%`,
    },
    interestTrends: interestTrends.map(i => ({ month: i._id, calculations: i.count, totalInterest: formatINRFromPaise(i.totalInterestPaise) })),
    waiverTrends: waiverTrends.map(w => ({ month: w._id, count: w.count, totalWaived: formatINRFromPaise(w.totalWaivedPaise) })),
    reversalTrends: reversalTrends.map(r => ({ month: r._id, count: r.count, totalReversed: formatINRFromPaise(r.totalReversedPaise) })),
    societyComparison: societyComparison.map(s => ({
      _id: String(s._id),
      name: s.name,
      slug: s.slug,
      memberCount: s.memberCount,
      billCount: s.billCount,
      collected: formatINRFromPaise(s.collected || 0),
      outstanding: formatINRFromPaise(s.outstanding || 0),
    })),
  };
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [analyticsData] = await Promise.all([getAnalyticsData(searchParamsObj)]);

  const { collectionEfficiency, paymentSuccessRate, overdueRatio, societyComparison } = analyticsData;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Cross-society analytics"
        title="Analytics"
        description="Platform-wide financial performance, trends, and society comparisons."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Collection Rate" value={collectionEfficiency.collectionRate} detail={`Collected: ${collectionEfficiency.totalCollected} / Billed: ${collectionEfficiency.totalBilled}`} icon={<TrendingUp className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Payment Success" value={paymentSuccessRate.successRate} detail={`${paymentSuccessRate.successful}/${paymentSuccessRate.total} successful`} icon={<CreditCard className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Overdue Ratio" value={overdueRatio.overduePercentage} detail={`Overdue: ${overdueRatio.overdueAmount} of ${overdueRatio.totalOutstanding}`} icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Total Outstanding" value={collectionEfficiency.totalOutstanding} icon={<DollarSign className="h-5 w-5 text-destructive" />} />
        <StatCard label="Total Collected" value={collectionEfficiency.totalCollected} tone="success" icon={<DollarSign className="h-5 w-5 text-emerald-500" />} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Society Growth</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">New societies registered per month</p>
          </div>
          <div className="p-5 space-y-3">
            {analyticsData.societyGrowth.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No data for selected period</p>
            ) : (
              analyticsData.societyGrowth.map((s, i) => (
                <div key={i} className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground w-24">{s.month}</span>
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, (s.count / Math.max(1, ...analyticsData.societyGrowth.map(x => x.count))) * 100)}%` }} />
                  </div>
                  <span className="text-sm font-medium text-foreground w-16 text-right">{s.count}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">User Growth</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">New users registered per month</p>
          </div>
          <div className="p-5 space-y-3">
            {analyticsData.userGrowth.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No data for selected period</p>
            ) : (
              analyticsData.userGrowth.map((u, i) => (
                <div key={i} className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground w-24">{u.month}</span>
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500 transition-all" style={{ width: `${Math.min(100, (u.count / Math.max(1, ...analyticsData.userGrowth.map(x => x.count))) * 100)}%` }} />
                  </div>
                  <span className="text-sm font-medium text-foreground w-16 text-right">{u.count}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-2">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Interest Trends</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Interest calculations and amounts per month</p>
          </div>
          <div className="p-5 space-y-3">
            {analyticsData.interestTrends.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No interest data for selected period</p>
            ) : (
              analyticsData.interestTrends.map((i, idx) => (
                <div key={idx} className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground w-24">{i.month}</span>
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-500 transition-all" style={{ width: `${Math.min(100, (i.calculations / Math.max(1, ...analyticsData.interestTrends.map(x => x.calculations))) * 100)}%` }} />
                  </div>
                  <span className="text-sm font-medium text-foreground w-28 text-right">{i.calculations} calcs</span>
                  <span className="text-sm font-medium text-foreground w-32 text-right">{i.totalInterest}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-2">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Waiver & Reversal Trends</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Monthly waiver and reversal activity</p>
          </div>
          <div className="p-5 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2">Waivers</h3>
                <div className="space-y-2">
                  {analyticsData.waiverTrends.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No waiver data</p>
                  ) : (
                    analyticsData.waiverTrends.map((w, idx) => (
                      <div key={idx} className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{w.month}</span>
                        <div className="flex items-center gap-4">
                          <span className="font-medium">{w.count}</span>
                          <span className="font-medium text-amber-500">{w.totalWaived}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2">Reversals</h3>
                <div className="space-y-2">
                  {analyticsData.reversalTrends.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No reversal data</p>
                  ) : (
                    analyticsData.reversalTrends.map((r, idx) => (
                      <div key={idx} className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{r.month}</span>
                        <div className="flex items-center gap-4">
                          <span className="font-medium">{r.count}</span>
                          <span className="font-medium text-destructive">{r.totalReversed}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-2">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Society Comparison</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Top societies by member count with financial metrics</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                  <th className="px-5 py-3">Society</th>
                  <th className="px-5 py-3">Members</th>
                  <th className="px-5 py-3">Bills</th>
                  <th className="px-5 py-3">Collected</th>
                  <th className="px-5 py-3">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-[13px]">
                {societyComparison.map((s, idx) => (
                  <tr key={idx} className="transition-colors hover:bg-muted/25">
                    <td className="px-5 py-3.5">
                      <Link href={`/main-admin/societies/${s._id}`} className="font-medium text-foreground hover:underline">
                        {s.name} ({s.slug})
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">{s.memberCount}</td>
                    <td className="px-5 py-3.5">{s.billCount}</td>
                    <td className="px-5 py-3.5 font-medium text-emerald-500">{s.collected}</td>
                    <td className="px-5 py-3.5 font-medium text-destructive">{s.outstanding}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}