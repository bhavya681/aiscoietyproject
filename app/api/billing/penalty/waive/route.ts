import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { IdempotencyConflictError, withIdempotency } from "@/app/lib/idempotency";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getRequestId } from "@/app/lib/requestContext";
import { isWithinMonthWindow } from "@/app/lib/adminAccess";
import { requireSocietyAdmin } from "@/app/lib/society";
import { penaltyWaiveSchema } from "@/app/lib/validation";
import { waivePenaltyForBill } from "@/app/lib/penaltyEngine";
import Bill from "@/app/models/Bill";

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);
    if (!gate.ok) return gate.response;
    const { context } = gate;
    const rate = await checkRateLimit(`penalty-waive:${context.auth.userId}`, 20, 60 * 1000);
    if (!rate.allowed) return apiError("Too many requests. Please try again later.", 429);

    const rawBody = await request.json().catch(() => null);
    const parsed = penaltyWaiveSchema.safeParse(rawBody);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? "Invalid waiver request.", 400);

    const bill = await Bill.findOne({
      _id: parsed.data.billId,
      societyId: context.societyId,
    }).select("dueDate").lean();

    if (!bill) return apiError("Bill not found.", 404);
    if (!isWithinMonthWindow(bill.dueDate)) {
      return apiError(
        "This bill is older than 12 months. Only a platform administrator can modify it.",
        403
      );
    }

    const wrapped = await withIdempotency(
      {
        scope: "penalty_waive",
        key: request.headers.get("idempotency-key") ?? undefined,
        userId: context.auth.userId,
        societyId: context.societyId,
        requestPayload: {
          societyId: context.societyId,
          billId: parsed.data.billId,
          amountPaise: parsed.data.amountPaise,
          reason: parsed.data.reason,
        },
        treatResultAsFailure: (result: any) => result?.ok === false,
      },
      () => waivePenaltyForBill({
        societyId: context.societyId,
        billId: parsed.data.billId,
        actorId: context.auth.userId,
        actorRole: context.membershipRole as "owner" | "admin",
        amountPaise: parsed.data.amountPaise,
        reason: parsed.data.reason,
        requestId: getRequestId(request),
      })
    );

    if (!wrapped.result.ok) return apiError(wrapped.result.message ?? "Penalty not waived.", 409);
    return apiSuccess({ ...wrapped.result, replayed: wrapped.replayed }, "Penalty waived successfully.", 200);
  } catch (error) {
    if (error instanceof IdempotencyConflictError) return apiError(error.message, 409);
    console.error("Penalty waive error:", error);
    return apiError(error instanceof RangeError ? error.message : "Internal server error.", error instanceof RangeError ? 400 : 500);
  }
}
