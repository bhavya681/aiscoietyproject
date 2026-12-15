import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { isValidObjectId } from "@/app/lib/auth";
import { getRequestId } from "@/app/lib/requestContext";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { requireSocietyPermission } from "@/app/lib/society";
import { recordMaintenancePayment, isPaymentMethod, type PaymentMethod } from "@/app/lib/maintenanceService";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import Payment from "@/app/models/Payment";
import PaymentRequest from "@/app/models/PaymentRequest";
import ChequeRecord from "@/app/models/ChequeRecord";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    if (!isValidObjectId(id)) return apiError("Invalid payment request id.", 400);
    const platform = await requirePlatformAdmin(request);
    let actorId = "";
    let societyId = "";
    if (platform.ok) {
      actorId = platform.context.auth.userId;
    } else {
      const society = await requireSocietyPermission(request, "approve_payments");
      if (!society.ok) return society.response;
      actorId = society.context.auth.userId;
      societyId = society.context.societyId;
    }

    const paymentRequest = await PaymentRequest.findById(id);
    if (!paymentRequest) return apiError("Payment request not found.", 404);
    if (societyId && String(paymentRequest.societyId) !== societyId) return apiError("Payment request not found.", 404);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = body?.action === "approve" || body?.action === "reject" ? body.action : null;
    if (!action) return apiError("Action must be approve or reject.", 400);
    if (paymentRequest.status !== "pending") return apiError(`This payment request is already ${paymentRequest.status}.`, 409);

    const reviewNote = typeof body?.note === "string" ? body.note.trim() : "";
    if (action === "reject") {
      paymentRequest.status = "rejected";
      paymentRequest.reviewedBy = actorId as never;
      paymentRequest.reviewedAt = new Date();
      paymentRequest.reviewNote = reviewNote;
      await paymentRequest.save();
      await writeAuditLog({ societyId: String(paymentRequest.societyId), actorId, action: "payment.request.rejected", entityType: "PaymentRequest", entityId: id, after: { status: "rejected", note: reviewNote }, requestId: getRequestId(request) });
      await notifyUserBestEffort({ userId: String(paymentRequest.userId), societyId: String(paymentRequest.societyId), type: "payment.request.rejected", title: "Payment request rejected", message: reviewNote ? `Your payment request was rejected: ${reviewNote}` : "Your payment request was rejected. Please contact the society office.", metadata: { paymentRequestId: id, link: "/maintenance" }, idempotencyKey: `payment-request:${id}:rejected` }).catch(() => undefined);
      return apiSuccess({ paymentRequest }, "Payment request rejected.", 200);
    }

    const paymentMethod = String(paymentRequest.paymentMethod);
    if (!isPaymentMethod(paymentMethod)) return apiError("Invalid payment method on request.", 409);
    const result = await recordMaintenancePayment({
      maintenanceId: String(paymentRequest.maintenanceId),
      requesterId: actorId,
      requesterRole: "admin",
      paymentMethod: paymentMethod as PaymentMethod,
      societyId: String(paymentRequest.societyId),
      amountPaise: Number(paymentRequest.amountPaise),
      idempotencyKey: `payment-request-settlement:${id}`,
      requestId: getRequestId(request),
    });
    if (!result.ok) return apiError(result.message, result.status);

    await Payment.findByIdAndUpdate(result.paymentId, {
      $set: { verificationStatus: "verified", verifiedBy: actorId, verifiedAt: new Date() },
    });
    if (paymentMethod === "cheque") {
      await ChequeRecord.create({
        societyId: paymentRequest.societyId,
        userId: paymentRequest.userId,
        billId: paymentRequest.billId ?? null,
        chequeNumber: paymentRequest.chequeNumber,
        bank: paymentRequest.bank,
        amountPaise: paymentRequest.amountPaise,
        chequeDate: paymentRequest.chequeDate ?? new Date(),
        receivedDate: new Date(),
        receivedBy: actorId,
        status: "received",
        paymentId: result.paymentId,
        remarks: paymentRequest.notes,
      });
    }
    paymentRequest.status = "approved";
    paymentRequest.reviewedBy = actorId as never;
    paymentRequest.reviewedAt = new Date();
    paymentRequest.reviewNote = reviewNote;
    paymentRequest.paymentId = result.paymentId as never;
    await paymentRequest.save();
    await writeAuditLog({ societyId: String(paymentRequest.societyId), actorId, action: "payment.request.approved", entityType: "PaymentRequest", entityId: id, after: { status: "approved", paymentId: result.paymentId, transactionId: result.transactionId }, requestId: getRequestId(request) });
    await notifyUserBestEffort({ userId: String(paymentRequest.userId), societyId: String(paymentRequest.societyId), type: "payment.request.approved", title: "Payment approved", message: `Your ${paymentMethod.replace("_", " ")} payment was approved and your bill has been updated.`, metadata: { paymentRequestId: id, paymentId: result.paymentId, link: "/maintenance/history" }, idempotencyKey: `payment-request:${id}:approved` }).catch(() => undefined);
    return apiSuccess({ paymentRequest, payment: result }, "Payment approved and recorded.", 200);
  } catch (error) {
    console.error("Review payment request error:", error);
    if ((error as { code?: number })?.code === 11000) return apiError("This cheque is already recorded.", 409);
    return apiError("Internal server error.", 500);
  }
}
