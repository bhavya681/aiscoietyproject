import Link from "next/link";
import { Suspense } from "react";
import { Building2, CreditCard, DollarSign, FileText, RefreshCw, History, Users, AlertTriangle, TrendingUp, CheckCircle2, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/ui/StatCard";
import { formatNumber } from "@/app/lib/utils";
import SocietyTable from "@/app/components/main-admin/SocietyTable";
import MetricCard from "@/app/components/main-admin/MetricCard";

async function getPlatformStats() {
  const { default: Society } = await import("@/app/models/Society");
  const { default: User } = await import("@/app/models/User");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: AuditLog } = await import("@/app/models/AuditLog");

  const [
    societiesCount,
    usersCount,
    membershipsCount,
    billsAgg,
    paymentsAgg,
    interestCalcsCount,
    waiversCount,
    auditLogsCount,
  ] = await Promise.all([
    Society.countDocuments(),
    User.countDocuments(),
    Membership.countDocuments({ status: "active" }),
    Bill.aggregate([
      {
        $group: {
          _id: null,
          totalBills: { $sum: 1 },
          totalBilledPaise: { $sum: { $add: ["$principalPaise", "$interestPaise"] } },
          totalCollectedPaise: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise"] } },
          totalOutstandingPaise: { $sum: "$outstandingPaise" },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: "success", reversedAt: null, reversalReference: { $in: [null, ""] } } },
      {
        $group: {
          _id: null,
          totalPayments: { $sum: 1 },
          totalAmountPaise: { $sum: "$amountPaise" },
        },
      },
    ]),
    InterestCalculation.countDocuments({ status: "active" }),
    InterestWaiver.countDocuments(),
    AuditLog.countDocuments(),
  ]);

  const bills = billsAgg[0] || {
    totalBills: 0,
    totalBilledPaise: 0,
    totalCollectedPaise: 0,
    totalOutstandingPaise: 0,
  };

  const payments = paymentsAgg[0] || { totalPayments: 0, totalAmountPaise: 0 };

  return {
    societies: societiesCount,
    users: usersCount,
    activeMembers: membershipsCount,
    bills: {
      total: bills.totalBills,
      billed: formatINRFromPaise(bills.totalBilledPaise),
      collected: formatINRFromPaise(bills.totalCollectedPaise),
      outstanding: formatINRFromPaise(bills.totalOutstandingPaise),
    },
    payments: {
      total: payments.totalPayments,
      amount: formatINRFromPaise(payments.totalAmountPaise),
    },
    interestCalculations: interestCalcsCount,
    waivers: waiversCount,
    auditLogs: auditLogsCount,
  };
}

async function getRecentSocieties(limit = 5) {
  const { default: Society } = await import("@/app/models/Society");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Bill } = await import("@/app/models/Bill");

  const societies = await Society.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .select("name slug address monthlyMaintenance createdAt")
    .lean();

  const societyIds = societies.map((s) => s._id);

  const [memberCounts, billCounts] = await Promise.all([
    Membership.aggregate([
      { $match: { societyId: { $in: societyIds }, status: "active" } },
      { $group: { _id: "$societyId", count: { $sum: 1 } } },
    ]),
    Bill.aggregate([
      { $match: { societyId: { $in: societyIds } } },
      { $group: { _id: "$societyId", count: { $sum: 1 }, outstanding: { $sum: "$outstandingPaise" } } },
    ]),
  ]);

  const memberMap = new Map(memberCounts.map((m) => [String(m._id), m.count]));
  const billMap = new Map(billCounts.map((b) => [String(b._id), { count: b.count, outstanding: b.outstanding }]));

  return societies.map((s) => {
    const id = String(s._id);
    return {
      ...s,
      memberCount: memberMap.get(id) || 0,
      billCount: billMap.get(id)?.count || 0,
      outstandingPaise: billMap.get(id)?.outstanding || 0,
    };
  });
}

export default async function MainAdminDashboardPage() {
  await requirePlatformAdminOrRedirect();

  const [stats, recentSocieties] = await Promise.all([getPlatformStats(), getRecentSocieties(5)]);

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Platform overview"
        title="Website Admin Dashboard"
        description="Global view across all societies, payments, and financial operations."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <MetricCard
          label="Societies"
          value={formatNumber(stats.societies)}
          icon={<Building2 className="h-5 w-5 text-primary" />}
          trend="Total registered"
        />
        <MetricCard
          label="Users"
          value={formatNumber(stats.users)}
          icon={<Users className="h-5 w-5 text-blue-500" />}
          trend="Platform accounts"
        />
        <MetricCard
          label="Active Members"
          value={formatNumber(stats.activeMembers)}
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />}
          trend="Across all societies"
        />
        <MetricCard
          label="Total Bills"
          value={formatNumber(stats.bills.total)}
          icon={<FileText className="h-5 w-5 text-amber-500" />}
          trend={stats.bills.billed + " billed"}
        />
        <MetricCard
          label="Collected"
          value={stats.bills.collected}
          icon={<CreditCard className="h-5 w-5 text-emerald-500" />}
          trend={"Outstanding: " + stats.bills.outstanding}
        />
        <MetricCard
          label="Payments"
          value={formatNumber(stats.payments.total)}
          icon={<DollarSign className="h-5 w-5 text-purple-500" />}
          trend={stats.payments.amount + " processed"}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <MetricCard
          label="Interest Calculations"
          value={formatNumber(stats.interestCalculations)}
          icon={<FileText className="h-5 w-5 text-indigo-500" />}
          trend="Active calculations"
        />
        <MetricCard
          label="Waivers"
          value={formatNumber(stats.waivers)}
          icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
          trend="Recorded waivers"
        />
        <MetricCard
          label="Audit Events"
          value={formatNumber(stats.auditLogs)}
          icon={<History className="h-5 w-5 text-muted-foreground" />}
          trend="Server-recorded"
        />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-foreground">Recent Societies</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Latest registered societies with key metrics</p>
          </div>
          <Link
            href="/main-admin/societies"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            View all <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <SocietyTable societies={recentSocieties} />
        </Suspense>
      </section>
    </div>
  );
}