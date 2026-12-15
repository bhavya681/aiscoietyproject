import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getRequestId } from "@/app/lib/requestContext";
import { getSocietyContext, hasSocietyPermission } from "@/app/lib/society";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { isPaymentMethod, PAYMENT_METHODS } from "@/app/lib/maintenanceService";
import { rupeesToPaise } from "@/app/lib/money";
import { createPaymentRequest } from "@/app/lib/paymentRequestService";
import PaymentRequest from "@/app/models/PaymentRequest";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    const { context } = gate;
    const canView = hasSocietyPermission(context.membershipRole, "view_financials");
    const canReview = hasSocietyPermission(context.membershipRole, "approve_payments");
    if (!canView && context.membershipRole !== "resident") return apiError("Financial access required.", 403);
    const filter: Record<string, unknown> = { societyId: context.societyId };
    if (!canReview) filter.userId = context.auth.userId;
    const status = request.nextUrl.searchParams.get("status");
    if (status && ["pending", "approved", "rejected", "cancelled"].includes(status)) filter.status = status;
    const requests = await PaymentRequest.find(filter)
      .populate("userId", "name email")
      .populate("maintenanceId", "dueDate pendingAmount")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return apiSuccess({ requests, canReview }, "Payment requests fetched.", 200);
  } catch (error) {
    console.error("Payment requests error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getCurrentAuthenticatedUser(request);
    if (!auth) return apiError("Authentication required.", 401);
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const maintenanceId = typeof body?.maintenanceId === "string" ? body.maintenanceId : "";
    const paymentMethod = body?.paymentMethod;
    if (!maintenanceId || !isPaymentMethod(paymentMethod)) {
      return apiError(`Maintenance id and a valid payment method are required (${PAYMENT_METHODS.join(", ")}).`, 400);
    }
    let amountPaise: number | undefined;
    if (body?.amount !== undefined) {
      try { amountPaise = rupeesToPaise(body.amount as string | number); } catch { return apiError("Invalid payment amount.", 400); }
    }
    const result = await createPaymentRequest({
      maintenanceId,
      userId: gate.context.auth.userId,
      societyId: gate.context.societyId,
      paymentMethod,
      amountPaise,
      reference: typeof body?.reference === "string" ? body.reference : undefined,
      chequeNumber: typeof body?.chequeNumber === "string" ? body.chequeNumber : undefined,
      bank: typeof body?.bank === "string" ? body.bank : undefined,
      chequeDate: typeof body?.chequeDate === "string" ? body.chequeDate : undefined,
      notes: typeof body?.notes === "string" ? body.notes : undefined,
      idempotencyKey: request.headers.get("idempotency-key") ?? undefined,
      requestId: getRequestId(request),
    });
    if (!result.ok) return apiError(result.message, result.status);
    return apiSuccess({ paymentRequest: result.request, replayed: result.replayed }, "Payment request submitted for society approval.", result.replayed ? 200 : 201);
  } catch (error) {
    console.error("Submit payment request error:", error);
    return apiError("Internal server error.", 500);
  }
}
