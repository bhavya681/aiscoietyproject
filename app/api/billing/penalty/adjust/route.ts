import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { IdempotencyConflictError, withIdempotency } from "@/app/lib/idempotency";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getRequestId } from "@/app/lib/requestContext";
import { requireSocietyAdmin } from "@/app/lib/society";
import { penaltyAdjustSchema } from "@/app/lib/validation";
import { adjustPenaltyForBill } from "@/app/lib/penaltyEngine";

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);
    if (!gate.ok) return gate.response;
    const { context } = gate;
    const rate = await checkRateLimit(`penalty-adjust:${context.auth.userId}`, 20, 60 * 1000);
    if (!rate.allowed) return apiError("Too many requests. Please try again later.", 429);

    const rawBody = await request.json().catch(() => null);
    const parsed = penaltyAdjustSchema.safeParse(rawBody);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? "Invalid adjustment request.", 400);

    const wrapped = await withIdempotency(
      {
        scope: "penalty_adjust",
        key: request.headers.get("idempotency-key") ?? undefined,
        userId: context.auth.userId,
        societyId: context.societyId,
        requestPayload: {
          societyId: context.societyId,
          billId: parsed.data.billId,
          newAmountPaise: parsed.data.newAmountPaise,
          reason: parsed.data.reason,
        },
        treatResultAsFailure: (result: any) => result?.ok === false,
      },
      () => adjustPenaltyForBill({
        societyId: context.societyId,
        billId: parsed.data.billId,
        actorId: context.auth.userId,
        actorRole: context.membershipRole as "owner" | "admin",
        newAmountPaise: parsed.data.newAmountPaise,
        reason: parsed.data.reason,
        requestId: getRequestId(request),
      })
    );

    if (!wrapped.result.ok) return apiError(wrapped.result.message ?? "Penalty not adjusted.", 409);
    return apiSuccess({ ...wrapped.result, replayed: wrapped.replayed }, "Penalty adjusted successfully.", 200);
  } catch (error) {
    if (error instanceof IdempotencyConflictError) return apiError(error.message, 409);
    console.error("Penalty adjust error:", error);
    return apiError(error instanceof RangeError ? error.message : "Internal server error.", error instanceof RangeError ? 400 : 500);
  }
}