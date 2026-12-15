import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import {
  isPaymentMethod,
  PAYMENT_METHODS,
  recordMaintenancePayment,
} from "@/app/lib/maintenanceService";
import { createPaymentRequest } from "@/app/lib/paymentRequestService";
import { rupeesToPaise } from "@/app/lib/money";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getRequestId } from "@/app/lib/requestContext";
import { canApprovePayments, getSocietyContext } from "@/app/lib/society";
import { payBillSchema } from "@/app/lib/validation";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentAuthenticatedUser(request);

    if (!user) {
      return apiError("Authentication required.", 401);
    }

    const rate = await checkRateLimit(
      `payment:${user.userId}`,
      20,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many payment attempts. Please try again later.", 429);
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid maintenance id.", 400);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = payBillSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ??
          `Invalid payment method. Allowed values: ${PAYMENT_METHODS.join(", ")}.`,
        400
      );
    }

    const { amount, paymentMethod } = parsed.data;

    if (!isPaymentMethod(paymentMethod)) {
      return apiError(
        `Invalid payment method. Allowed values: ${PAYMENT_METHODS.join(", ")}.`,
        400
      );
    }

    let amountPaise: number | undefined;

    if (amount !== undefined) {
      try {
        amountPaise = rupeesToPaise(amount);
      } catch {
        return apiError("Invalid payment amount.", 400);
      }
    }

    const societyResult = await getSocietyContext(request);

    if (!societyResult.ok) {
      return apiError(societyResult.message, societyResult.status);
    }

    const { context } = societyResult;

    if (!canApprovePayments(context.membershipRole)) {
      const requestResult = await createPaymentRequest({
        maintenanceId: id,
        userId: context.auth.userId,
        societyId: context.societyId,
        paymentMethod,
        amountPaise,
        reference: typeof rawBody?.reference === "string" ? rawBody.reference : undefined,
        chequeNumber: typeof rawBody?.chequeNumber === "string" ? rawBody.chequeNumber : undefined,
        bank: typeof rawBody?.bank === "string" ? rawBody.bank : undefined,
        chequeDate: typeof rawBody?.chequeDate === "string" ? rawBody.chequeDate : undefined,
        notes: typeof rawBody?.notes === "string" ? rawBody.notes : undefined,
        idempotencyKey: request.headers.get("idempotency-key") ?? undefined,
        requestId: getRequestId(request),
      });
      if (!requestResult.ok) return apiError(requestResult.message, requestResult.status);
      return apiSuccess(
        { paymentRequest: requestResult.request, pending: true, replayed: requestResult.replayed },
        "Payment request sent to the society committee for approval.",
        requestResult.replayed ? 200 : 202
      );
    }

    const result = await recordMaintenancePayment({
      maintenanceId: id,
      requesterId: context.auth.userId,
      requesterRole: "admin",
      paymentMethod,
      societyId: context.societyId,
      amountPaise,
      idempotencyKey: request.headers.get("idempotency-key") ?? undefined,
      requestId: getRequestId(request),
    });

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    return apiSuccess(
      {
        amount: result.amount,
        amountPaise: result.amountPaise,
        transactionId: result.transactionId,
        paymentId: result.paymentId,
        billId: result.billId ?? null,
        allocationId: result.allocationId ?? null,
        replayed: result.replayed,
      },
      `Payment of ₹${result.amount.toLocaleString("en-IN")} recorded successfully.`,
      200
    );
  } catch (error) {
    console.error("Payment error:", error);

    return apiError("Internal server error.", 500);
  }
}
