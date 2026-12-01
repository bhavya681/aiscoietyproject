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
import { interestCalculateSchema } from "@/app/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `interest-calculate:${context.auth.userId}`,
      20,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError(
        "Too many calculation requests. Please try again later.",
        429
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = interestCalculateSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid interest calculation request.",
        400
      );
    }

    const input = {
      societyId: context.societyId,
      billId: parsed.data.billId,
      actorId: context.auth.userId,
      actorRole: context.membershipRole,
      asOfDate: parsed.data.asOfDate,
      recalculate: parsed.data.recalculate,
      reason: parsed.data.reason,
      requestId: getRequestId(request),
    };

    const wrapped = await withIdempotency(
      {
        scope: "interest_calculate",
        key: request.headers.get("idempotency-key") ?? undefined,
        userId: context.auth.userId,
        societyId: context.societyId,
        requestPayload: {
          societyId: input.societyId,
          billId: input.billId,
          asOfDate: input.asOfDate,
          recalculate: input.recalculate,
          reason: input.reason ?? null,
        },
        treatResultAsFailure: (result) => !result.ok,
      },
      () => interestService.calculate(input)
    );

    if (!wrapped.result.ok) {
      return apiError(wrapped.result.message, wrapped.result.status);
    }

    return apiSuccess(
      { ...wrapped.result.data, replayed: wrapped.replayed },
      "Interest calculated.",
      200
    );
  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      return apiError(error.message, 409);
    }

    console.error("Interest calculation error:", error);

    return apiError("Internal server error.", 500);
  }
}
