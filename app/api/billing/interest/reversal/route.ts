import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import {
  IdempotencyConflictError,
  withIdempotency,
} from "@/app/lib/idempotency";
import { interestService } from "@/app/lib/interestService";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getRequestId } from "@/app/lib/requestContext";
import { requireSocietyAdmin } from "@/app/lib/society";
import { interestReversalSchema } from "@/app/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `interest-reversal:${context.auth.userId}`,
      10,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many reversal requests. Please try again later.", 429);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = interestReversalSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid reversal request.",
        400
      );
    }

    const wrapped = await withIdempotency(
      {
        scope: "payment_reversal",
        key: request.headers.get("idempotency-key") ?? undefined,
        userId: context.auth.userId,
        societyId: context.societyId,
        requestPayload: {
          societyId: context.societyId,
          allocationId: parsed.data.allocationId,
          reason: parsed.data.reason,
        },
        treatResultAsFailure: (result) => !result.ok,
      },
      () =>
        interestService.reversePayment({
          societyId: context.societyId,
          allocationId: parsed.data.allocationId,
          actorId: context.auth.userId,
          actorRole: context.membershipRole,
          reason: parsed.data.reason,
          requestId: getRequestId(request),
        })
    );

    if (!wrapped.result.ok) {
      return apiError(wrapped.result.message, wrapped.result.status);
    }

    return apiSuccess(
      { ...wrapped.result.data, replayed: wrapped.replayed },
      "Payment allocation reversed.",
      200
    );
  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      return apiError(error.message, 409);
    }
    console.error("Payment reversal error:", error);

    return apiError("Internal server error.", 500);
  }
}
