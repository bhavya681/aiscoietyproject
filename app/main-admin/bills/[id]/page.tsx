import { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import BillDetailClient from "./BillDetailClient";

type BillDetail = {
  _id: string;
  billNumber: string;
  societyId: string;
  societyName: string;
  societySlug: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  flat: string;
  billingPeriod: string;
  financialYear: string;
  principalPaise: number;
  paidPrincipalPaise: number;
  outstandingPrincipalPaise: number;
  interestPaise: number;
  paidInterestPaise: number;
  waivedInterestPaise: number;
  penaltyPaise: number;
  paidPenaltyPaise: number;
  waivedPenaltyPaise: number;
  totalPayablePaise: number;
  outstandingPaise: number;
  status: string;
  paymentStatus: string;
  dueDate: string;
  issueDate: string;
  reason: string;
  createdBy: string | null;
  source: string;
  cancelledAt: string | null;
  cancellationReason: string;
  createdAt: string;
  updatedAt: string;
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `Bill ${id} | Website Admin` };
}

async function fetchBillDetail(billId: string): Promise<BillDetail | null> {
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: User } = await import("@/app/models/User");

  const bill = await Bill.findById(billId).lean();

  if (!bill) return null;

  const society = await Society.findById(bill.societyId).select("_id name slug").lean();
  const user = bill.userId ? await User.findById(bill.userId).select("_id name email").lean() : null;
  const membership = bill.userId && bill.societyId
    ? await Membership.findOne({ userId: bill.userId, societyId: bill.societyId }).select("flat").lean()
    : null;

  return {
    _id: String(bill._id),
    billNumber: bill.billNumber,
    societyId: String(bill.societyId),
    societyName: society?.name ?? "—",
    societySlug: society?.slug ?? "—",
    userId: bill.userId ? String(bill.userId) : null,
    userName: user?.name ?? null,
    userEmail: user?.email ?? null,
    flat: membership?.flat ?? bill.flat ?? "",
    billingPeriod: bill.billingPeriod,
    financialYear: bill.financialYear,
    principalPaise: bill.principalPaise,
    paidPrincipalPaise: bill.paidPrincipalPaise,
    outstandingPrincipalPaise: bill.outstandingPrincipalPaise,
    interestPaise: bill.interestPaise,
    paidInterestPaise: bill.paidInterestPaise,
    waivedInterestPaise: bill.waivedInterestPaise,
    penaltyPaise: bill.penaltyPaise,
    paidPenaltyPaise: bill.paidPenaltyPaise,
    waivedPenaltyPaise: bill.waivedPenaltyPaise,
    totalPayablePaise: bill.totalPayablePaise,
    outstandingPaise: bill.outstandingPaise,
    status: bill.status,
    paymentStatus: bill.paymentStatus,
    dueDate: bill.dueDate ? bill.dueDate.toISOString() : "",
    issueDate: bill.issueDate ? bill.issueDate.toISOString() : "",
    reason: bill.reason,
    createdBy: bill.createdBy ? String(bill.createdBy) : null,
    source: bill.source,
    cancelledAt: bill.cancelledAt ? bill.cancelledAt.toISOString() : null,
    cancellationReason: bill.cancellationReason,
    createdAt: bill.createdAt ? bill.createdAt.toISOString() : "",
    updatedAt: bill.updatedAt ? bill.updatedAt.toISOString() : "",
  };
}

export default async function BillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdminOrRedirect();

  const { id } = await params;
  const bill = await fetchBillDetail(id);

  if (!bill) {
    notFound();
  }

  return <BillDetailClient initialBill={bill} billId={id} />;
}
