import Link from "next/link";
import { Suspense } from "react";
import { Metadata } from "next";
import { Building2, Users, FileText, DollarSign, CreditCard, History, AlertTriangle, TrendingUp, ChevronRight, Edit, Trash2, MoreHorizontal, Shield, CheckCircle2 } from "lucide-react";

import { notFound } from "next/navigation";
import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import { formatNumber } from "@/app/lib/utils";
import PageHeader from "@/app/components/ui/PageHeader";
import MetricCard from "@/app/components/main-admin/MetricCard";
import SocietyDetailTable from "@/app/components/main-admin/SocietyDetailTable";
import BillTable from "@/app/components/main-admin/BillTable";
import PaymentTable from "@/app/components/main-admin/PaymentTable";

interface SocietyDetailProps {
  params: Promise<{ id: string }>;
}

async function getSocietyDetail(societyId: string) {
  const { default: Society } = await import("@/app/models/Society");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: User } = await import("@/app/models/User");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: InterestCalculation } = await import("@/app/models/InterestCalculation");
  const { default: InterestWaiver } = await import("@/app/models/InterestWaiver");
  const { default: InterestConfig } = await import("@/app/models/InterestConfig");
  const { default: AuditLog } = await import("@/app/models/AuditLog");
  const { default: Maintenance } = await import("@/app/models/Maintenance");

  const society = await Society.findById(societyId).lean();
  if (!society) return null;

  const [
    membersAgg,
    billsAgg,
    paymentsAgg,
    interestCalcsAgg,
    waiversAgg,
    configs,
    auditLogsCount,
    maintenanceAgg,
  ] = await Promise.all([
    Membership.aggregate([
      { $match: { societyId: society._id, status: "active" } },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      {
        $project: {
          _id: 1,
          role: 1,
          flat: 1,
          joinedAt: "$createdAt",
          "user._id": 1,
          "user.name": 1,
          "user.email": 1,
          "user.phone": 1,
        },
      },
      { $sort: { joinedAt: 1 } },
    ]),
    Bill.aggregate([
      { $match: { societyId: society._id } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          billedPaise: { $sum: { $add: ["$principalPaise", "$interestPaise"] } },
          collectedPaise: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise"] } },
          outstandingPaise: { $sum: "$outstandingPaise" },
          interestPaise: { $sum: "$interestPaise" },
          paidInterestPaise: { $sum: "$paidInterestPaise" },
          waivedInterestPaise: { $sum: "$waivedInterestPaise" },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { societyId: society._id, status: "success", reversedAt: null, reversalReference: { $in: [null, ""] } } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          amountPaise: { $sum: "$amountPaise" },
        },
      },
    ]),
    InterestCalculation.aggregate([
      { $match: { societyId: society._id, status: "active" } },
      { $group: { _id: null, count: { $sum: 1 }, totalInterestPaise: { $sum: "$interestPaise" } } },
    ]),
    InterestWaiver.aggregate([
      { $match: { societyId: society._id } },
      { $group: { _id: null, count: { $sum: 1 }, totalWaivedPaise: { $sum: "$amountPaise" } } },
    ]),
    InterestConfig.find({ societyId: society._id })
      .sort({ version: 1 })
      .select("version effectiveFrom effectiveTo annualRateBasisPoints gracePeriodDays dayCountConvention roundingPolicy description createdBy createdAt")
      .lean(),
    AuditLog.countDocuments({ societyId: society._id }),
    Maintenance.aggregate([
      { $match: { societyId: society._id, billId: null } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          open: { $sum: { $cond: [{ $ne: ["$status", "paid"] }, 1, 0] } },
          outstandingPaise: { $sum: { $multiply: ["$pendingAmount", 100] } },
        },
      },
    ]),
  ]);

  const members = membersAgg;
  const bills = billsAgg[0] || { total: 0, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0, interestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0 };
  const payments = paymentsAgg[0] || { total: 0, amountPaise: 0 };
  const interestCalcs = interestCalcsAgg[0] || { count: 0, totalInterestPaise: 0 };
  const waivers = waiversAgg[0] || { count: 0, totalWaivedPaise: 0 };
  const maintenance = maintenanceAgg[0] || { total: 0, open: 0, outstandingPaise: 0 };

  const interestDuePaise = Math.max(0, bills.interestPaise - bills.paidInterestPaise - bills.waivedInterestPaise);

  return {
    society: {
      ...society,
      _id: String(society._id),
      createdAt: society.createdAt?.toISOString?.() || society.createdAt,
    },
    members,
    bills: {
      ...bills,
      billed: formatINRFromPaise(bills.billedPaise),
      collected: formatINRFromPaise(bills.collectedPaise),
      outstanding: formatINRFromPaise(bills.outstandingPaise),
      interestDue: formatINRFromPaise(interestDuePaise),
      interestTotal: formatINRFromPaise(bills.interestPaise),
      interestPaid: formatINRFromPaise(bills.paidInterestPaise),
      interestWaived: formatINRFromPaise(bills.waivedInterestPaise),
    },
    payments: {
      ...payments,
      amount: formatINRFromPaise(payments.amountPaise),
    },
    interestCalcs: {
      count: interestCalcs.count,
      totalInterest: formatINRFromPaise(interestCalcs.totalInterestPaise),
    },
    waivers: {
      count: waivers.count,
      totalWaived: formatINRFromPaise(waivers.totalWaivedPaise),
    },
    configs,
    auditLogsCount,
    maintenance: {
      ...maintenance,
      outstanding: formatINRFromPaise(maintenance.outstandingPaise),
    },
  };
}

async function getBills(societyId: string) {
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Membership } = await import("@/app/models/Membership");

  const bills = await Bill.find({ societyId })
    .sort({ dueDate: -1 })
    .limit(50)
    .lean();

  const userIds = [...new Set(bills.map((b) => String(b.userId)))];
  const members = await Membership.find({ userId: { $in: userIds }, societyId })
    .select("userId flat")
    .lean();
  const flatMap = new Map(members.map((m) => [String(m.userId), m.flat]));

  return bills.map((bill) => ({
    ...bill,
    _id: String(bill._id),
    flat: flatMap.get(String(bill.userId)) || "—",
    totalPayable: formatINRFromPaise(bill.totalPayablePaise),
    outstanding: formatINRFromPaise(bill.outstandingPaise),
    principal: formatINRFromPaise(bill.principalPaise),
    interest: formatINRFromPaise(bill.interestPaise),
    paidPrincipal: formatINRFromPaise(bill.paidPrincipalPaise),
    paidInterest: formatINRFromPaise(bill.paidInterestPaise),
    waivedInterest: formatINRFromPaise(bill.waivedInterestPaise),
    dueDate: bill.dueDate?.toISOString?.().slice(0, 10) || "",
    issueDate: bill.issueDate?.toISOString?.().slice(0, 10) || "",
  }));
}

async function getPayments(societyId: string) {
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Bill } = await import("@/app/models/Bill");

  const payments = await Payment.find({ societyId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  const userIds = [...new Set(payments.map((p) => String(p.userId)))];
  const members = await Membership.find({ userId: { $in: userIds }, societyId })
    .select("userId flat")
    .lean();
  const flatMap = new Map(members.map((m) => [String(m.userId), m.flat]));

  const billIds = [...new Set(payments.map((p) => String(p.billId)).filter(Boolean))];
  const bills = await Bill.find({ _id: { $in: billIds } })
    .select("billNumber")
    .lean();
  const billMap = new Map(bills.map((b) => [String(b._id), b.billNumber]));

  return payments.map((payment) => ({
    ...payment,
    _id: String(payment._id),
    flat: flatMap.get(String(payment.userId)) || "—",
    amount: formatINRFromPaise(payment.amountPaise),
    billNumber: payment.billId ? billMap.get(String(payment.billId)) || "—" : "Legacy",
    createdAt: payment.createdAt?.toISOString?.() || payment.createdAt,
    status: payment.status,
    reversed: !!payment.reversedAt,
  }));
}

export async function generateMetadata({ params }: SocietyDetailProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Society ${id} | Platform Admin`,
  };
}

export default async function SocietyDetailPage({ params }: SocietyDetailProps) {
  await requirePlatformAdminOrRedirect();

  const { id } = await params;
  const [detail, bills, payments] = await Promise.all([
    getSocietyDetail(id),
    getBills(id),
    getPayments(id),
  ]);

  if (!detail) {
    notFound();
  }

  const { society, members, bills: billsSummary, payments: paymentsSummary, interestCalcs, waivers, configs, auditLogsCount, maintenance } = detail;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow={`Society • ${society.slug}`}
        title={society.name}
        description={society.address || "No address provided"}
        action={
          <div className="flex items-center gap-2">
            <Link
              href={`/main-admin/societies/${society._id}/financials`}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <FileText className="h-3.5 w-3.5" />
              Financials
            </Link>
            <Link
              href={`/main-admin/societies/${society._id}/members`}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Users className="h-3.5 w-3.5" />
              Members
            </Link>
          </div>
        }
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <MetricCard label="Members" value={formatNumber(members.length)} icon={<Users className="h-5 w-5 text-primary" />} />
        <MetricCard label="Bills" value={formatNumber(billsSummary.total)} icon={<FileText className="h-5 w-5 text-amber-500" />} trend={billsSummary.billed + " billed"} />
        <MetricCard label="Collected" value={billsSummary.collected} icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />} trend={"Outstanding: " + billsSummary.outstanding} />
        <MetricCard label="Interest Due" value={billsSummary.interestDue} icon={<DollarSign className="h-5 w-5 text-amber-500" />} trend={"Total: " + billsSummary.interestTotal} />
        <MetricCard label="Payments" value={formatNumber(paymentsSummary.total)} icon={<CreditCard className="h-5 w-5 text-blue-500" />} trend={paymentsSummary.amount + " processed"} />
        <MetricCard label="Interest Calcs" value={formatNumber(interestCalcs.count)} icon={<Shield className="h-5 w-5 text-indigo-500" />} trend={interestCalcs.totalInterest + " total"} />
        <MetricCard label="Waivers" value={formatNumber(waivers.count)} icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} trend={waivers.totalWaived + " waived"} />
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Bills</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Monthly bills generated for this society</p>
            </div>
            <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
              {bills.length} bills
            </span>
          </div>
          <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
            <BillTable bills={bills} societyId={society._id} />
          </Suspense>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-5">
          <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Recent Payments</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Verified payments across this society</p>
            </div>
            <Link
              href={`/main-admin/payments?society=${society._id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              View all <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
            <PaymentTable payments={payments} societyId={society._id} />
          </Suspense>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-6">
          <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Members</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">All active members in this society</p>
            </div>
            <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
              {members.length} members
            </span>
          </div>
          <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
            <SocietyDetailTable members={members} societyId={society._id} />
          </Suspense>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-6">
          <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Interest Configurations</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Versioned interest rate configurations</p>
            </div>
            <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
              {configs.length} configs
            </span>
          </div>
          <div className="divide-y divide-border/60">
            {configs.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <Shield className="mx-auto h-8 w-8 text-muted-foreground/60" />
                <p className="mt-3 text-sm font-medium text-foreground">No interest configurations</p>
                <p className="mt-1 text-xs text-muted-foreground">Create configurations to enable interest calculations.</p>
              </div>
            ) : (
              configs.map((config) => (
                <div key={config._id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                      <Shield className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Version {config.version}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {config.effectiveFrom} to {config.effectiveTo || "present"} •{" "}
                        {config.annualRateBasisPoints / 100}% p.a. • {config.dayCountConvention} • {config.roundingPolicy}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span>Grace: {config.gracePeriodDays}d</span>
                    {config.description && <span className="max-w-xs truncate">{config.description}</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-12">
          <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Legacy Maintenance</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Maintenance records not linked to bills</p>
            </div>
            <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
              {maintenance.total} records • {maintenance.outstanding} outstanding
            </span>
          </div>
          <div className="px-5 py-4 text-center text-sm text-muted-foreground">
            Legacy maintenance records are managed via the society admin panel.
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-12">
          <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">Audit Logs</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Server-recorded actions for this society</p>
            </div>
            <Link
              href={`/main-admin/audit?society=${society._id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              View all {auditLogsCount} events <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="px-5 py-4 text-center text-sm text-muted-foreground">
            {auditLogsCount} audit events recorded. Use the audit center for filtering and search.
          </div>
        </section>
      </div>
    </div>
  );
}