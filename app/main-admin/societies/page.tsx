import { Suspense } from "react";
import Link from "next/link";
import { Building2, Plus, Search, Filter, ChevronRight, MoreHorizontal, Edit, Trash2, Users, FileText, DollarSign, Shield, AlertTriangle } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import { formatNumber } from "@/app/lib/utils";
import PageHeader from "@/app/components/ui/PageHeader";
import SocietyTable from "@/app/components/main-admin/SocietyTable";
import MetricCard from "@/app/components/main-admin/MetricCard";

async function getSocietiesStats() {
  const { default: Society } = await import("@/app/models/Society");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: AuditLog } = await import("@/app/models/AuditLog");

  const [
    totalSocieties,
    activeMembersAgg,
    billsAgg,
    paymentsAgg,
    interestCalcsCount,
    waiversCount,
    auditLogsCount,
  ] = await Promise.all([
    Society.countDocuments(),
    Membership.aggregate([
      { $match: { status: "active" } },
      { $group: { _id: null, total: { $sum: 1 } } },
    ]),
    Bill.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          billedPaise: { $sum: { $add: ["$principalPaise", "$interestPaise"] } },
          collectedPaise: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise"] } },
          outstandingPaise: { $sum: "$outstandingPaise" },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: "success", reversedAt: null, reversalReference: { $in: [null, ""] } } },
      { $group: { _id: null, total: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
    ]),
    InterestCalculation.countDocuments({ status: "active" }),
    InterestWaiver.countDocuments(),
    AuditLog.countDocuments(),
  ]);

  const activeMembers = activeMembersAgg[0]?.total || 0;
  const bills = billsAgg[0] || { total: 0, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0 };
  const payments = paymentsAgg[0] || { total: 0, amountPaise: 0 };

  return {
    totalSocieties,
    activeMembers,
    bills: {
      total: bills.total,
      billed: formatINRFromPaise(bills.billedPaise),
      collected: formatINRFromPaise(bills.collectedPaise),
      outstanding: formatINRFromPaise(bills.outstandingPaise),
    },
    payments: {
      total: payments.total,
      amount: formatINRFromPaise(payments.amountPaise),
    },
    interestCalcs: interestCalcsCount,
    waivers: waiversCount,
    auditLogs: auditLogsCount,
  };
}

async function getAllSocieties() {
  const { default: Society } = await import("@/app/models/Society");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Bill } = await import("@/app/models/Bill");

  const societies = await Society.find()
    .sort({ createdAt: -1 })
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

export default async function SocietiesPage() {
  await requirePlatformAdminOrRedirect();

  const [stats, societies] = await Promise.all([getSocietiesStats(), getAllSocieties()]);

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global management"
        title="Societies"
        description="View and manage all societies on the platform."
        action={
          <Link
            href="/main-admin/societies/new"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Society
          </Link>
        }
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <MetricCard
          label="Total Societies"
          value={formatNumber(stats.totalSocieties)}
          icon={<Building2 className="h-5 w-5 text-primary" />}
        />
        <MetricCard
          label="Active Members"
          value={formatNumber(stats.activeMembers)}
          icon={<Users className="h-5 w-5 text-emerald-500" />}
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
          icon={<DollarSign className="h-5 w-5 text-emerald-500" />}
          trend={"Outstanding: " + stats.bills.outstanding}
        />
        <MetricCard
          label="Payments"
          value={formatNumber(stats.payments.total)}
          icon={<Shield className="h-5 w-5 text-blue-500" />}
          trend={stats.payments.amount + " processed"}
        />
        <MetricCard
          label="Interest Calcs"
          value={formatNumber(stats.interestCalcs)}
          icon={<AlertTriangle className="h-5 w-5 text-indigo-500" />}
          trend="Active"
        />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-foreground">All Societies</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {societies.length} societies registered on the platform
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search societies..."
                className="h-9 w-64 pl-10 pr-4 rounded-[10px] border border-input bg-card text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/10"
              />
            </div>
            <Filter className="h-4 w-4 text-muted-foreground" />
          </div>
        </div>

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <SocietyTable societies={societies} />
        </Suspense>
      </section>
    </div>
  );
}