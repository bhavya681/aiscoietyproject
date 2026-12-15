import { writeAuditLog } from "@/app/lib/audit";
import { isValidObjectId } from "@/app/lib/auth";
import { normalizeLegacyAmountToPaise } from "@/app/lib/legacyMoney";
import { paiseToRupees } from "@/app/lib/money";
import { paymentDedupeKey } from "@/app/lib/paymentDedupe";
import { notifySocietyAdminsBestEffort } from "@/app/lib/notifications";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";
import PaymentRequest from "@/app/models/PaymentRequest";
import PaymentConfiguration from "@/app/models/PaymentConfiguration";
import { isPaymentMethod, type PaymentMethod } from "@/app/lib/maintenanceService";

type BillBalance = {
  _id: unknown;
  interestPaise?: number;
  paidInterestPaise?: number;
  waivedInterestPaise?: number;
  penaltyPaise?: number;
  paidPenaltyPaise?: number;
  waivedPenaltyPaise?: number;
  outstandingPrincipalPaise?: number;
};

type RequestResult =
  | { ok: true; request: Record<string, unknown>; replayed: boolean }
  | { ok: false; status: 400 | 404 | 409 | 500; message: string };

export async function createPaymentRequest(input: {
  maintenanceId: string;
  userId: string;
  societyId: string;
  paymentMethod: PaymentMethod;
  amountPaise?: number;
  reference?: string;
  chequeNumber?: string;
  bank?: string;
  chequeDate?: string;
  notes?: string;
  idempotencyKey?: string;
  requestId?: string;
}): Promise<RequestResult> {
  if (!isValidObjectId(input.maintenanceId) || !isValidObjectId(input.societyId)) {
    return { ok: false, status: 400, message: "Invalid payment request." };
  }
  if (!isPaymentMethod(input.paymentMethod)) {
    return { ok: false, status: 400, message: "Invalid payment method." };
  }
  if (input.paymentMethod === "upi") {
    const approvedConfig = await PaymentConfiguration.exists({ societyId: input.societyId, status: "approved" });
    if (!approvedConfig) {
      return { ok: false, status: 409, message: "UPI payments are not available until the society payment account is approved by the main admin." };
    }
  }
  if (input.amountPaise !== undefined && (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)) {
    return { ok: false, status: 400, message: "Invalid payment amount." };
  }
  if (input.paymentMethod === "cheque") {
    if (!input.chequeNumber?.trim() || !input.bank?.trim()) {
      return { ok: false, status: 400, message: "Cheque number and bank are required for cheque requests." };
    }
    if (!input.chequeDate || Number.isNaN(new Date(input.chequeDate).getTime())) {
      return { ok: false, status: 400, message: "A valid cheque date is required." };
    }
  }

  const dedupeKey = input.idempotencyKey?.trim() || paymentDedupeKey({
    requesterId: input.userId,
    maintenanceId: input.maintenanceId,
    societyId: input.societyId,
    paymentMethod: input.paymentMethod,
  });

  const existing = await PaymentRequest.findOne({ societyId: input.societyId, idempotencyKey: dedupeKey }).lean();
  if (existing) return { ok: true, request: existing as unknown as Record<string, unknown>, replayed: true };

  const maintenance = await Maintenance.findOne({
    _id: input.maintenanceId,
    societyId: input.societyId,
    userId: input.userId,
  }).lean();
  if (!maintenance) return { ok: false, status: 404, message: "Maintenance record not found." };

  const bill = maintenance.billId
    ? await Bill.findOne({ _id: maintenance.billId, societyId: input.societyId }).lean() as unknown as BillBalance | null
    : null;
  let outstandingPaise = 0;
  if (bill) {
    const interestDue = Math.max(0, Number(bill.interestPaise ?? 0) - Number(bill.paidInterestPaise ?? 0) - Number(bill.waivedInterestPaise ?? 0));
    const penaltyDue = Math.max(0, Number(bill.penaltyPaise ?? 0) - Number(bill.paidPenaltyPaise ?? 0) - Number(bill.waivedPenaltyPaise ?? 0));
    outstandingPaise = Number(bill.outstandingPrincipalPaise ?? 0) + interestDue + penaltyDue;
  } else {
    try {
      outstandingPaise = normalizeLegacyAmountToPaise(maintenance.pendingAmount);
    } catch {
      return { ok: false, status: 409, message: "This maintenance balance must be normalized before payment." };
    }
  }
  if (outstandingPaise <= 0) return { ok: false, status: 409, message: "There is nothing left to pay on this record." };

  const pending = await PaymentRequest.aggregate<{ total: number }>([
    { $match: { maintenanceId: maintenance._id, status: "pending" } },
    { $group: { _id: null, total: { $sum: "$amountPaise" } } },
  ]);
  const alreadyRequestedPaise = Number(pending[0]?.total ?? 0);
  const requestedPaise = input.amountPaise ?? Math.max(0, outstandingPaise - alreadyRequestedPaise);
  if (!Number.isSafeInteger(requestedPaise) || requestedPaise <= 0 || requestedPaise > outstandingPaise - alreadyRequestedPaise) {
    return { ok: false, status: 409, message: "The requested amount is already covered by another pending request or exceeds the outstanding balance." };
  }

  try {
    const request = await PaymentRequest.create({
      societyId: input.societyId,
      userId: input.userId,
      maintenanceId: input.maintenanceId,
      billId: bill?._id ?? maintenance.billId ?? null,
      amountPaise: requestedPaise,
      paymentMethod: input.paymentMethod,
      reference: input.reference?.trim() ?? "",
      chequeNumber: input.chequeNumber?.trim() ?? "",
      bank: input.bank?.trim() ?? "",
      chequeDate: input.chequeDate ? new Date(input.chequeDate) : null,
      notes: input.notes?.trim() ?? "",
      idempotencyKey: dedupeKey,
    });

    await writeAuditLog({
      societyId: input.societyId,
      actorId: input.userId,
      action: "payment.requested",
      entityType: "PaymentRequest",
      entityId: String(request._id),
      after: { amountPaise: requestedPaise, paymentMethod: input.paymentMethod, maintenanceId: input.maintenanceId },
      requestId: input.requestId,
    });
    await notifySocietyAdminsBestEffort({
      societyId: input.societyId,
      excludeUserId: input.userId,
      type: "payment.requested",
      title: "Payment approval needed",
      message: `A ${input.paymentMethod.replace("_", " ")} payment request for ₹${paiseToRupees(requestedPaise).toLocaleString("en-IN")} is awaiting review.`,
      metadata: { paymentRequestId: String(request._id), link: "/admin?tab=payments" },
      idempotencyKeyFor: (id) => `payment-request:${request._id}:${id}`,
    });
    return { ok: true, request: request.toObject() as unknown as Record<string, unknown>, replayed: false };
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      const duplicate = await PaymentRequest.findOne({ societyId: input.societyId, idempotencyKey: dedupeKey }).lean();
      if (duplicate) return { ok: true, request: duplicate as unknown as Record<string, unknown>, replayed: true };
    }
    console.error("Create payment request error:", error);
    return { ok: false, status: 500, message: "Internal server error." };
  }
}
