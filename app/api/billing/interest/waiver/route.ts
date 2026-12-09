import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import {
  IdempotencyConflictError,
  withIdempotency,
} from "@/app/lib/idempotency";
import { interestService } from "@/app/lib/interestService";
import { rupeesToPaise } from "@/app/lib/money";
import { getRequestId } from "@/app/lib/requestContext";
import { isWithinMonthWindow } from "@/app/lib/adminAccess";
import { requireSocietyAdmin } from "@/app/lib/society";
import { interestWaiverSchema } from "@/app/lib/validation";
import Bill from "@/app/models/Bill";

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rawBody = await request.json().catch(() => null);
    const parsed = interestWaiverSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid interest waiver request.",
        400
      );
    }

    const bill = await Bill.findOne({
      _id: parsed.data.billId,
      societyId: context.societyId,
    }).select("dueDate").lean();

    if (!bill) {
      return apiError("Bill not found.", 404);
    }

    if (!isWithinMonthWindow(bill.dueDate)) {
      return apiError(
        "This bill is older than 12 months. Only a platform administrator can modify it.",
        403
      );
    }

    let amountPaise: number;

    try {
      amountPaise = rupeesToPaise(parsed.data.amount);
    } catch {
      return apiError("Invalid waiver amount.", 400);
    }

    const input = {
      societyId: context.societyId,
      billId: parsed.data.billId,
      actorId: context.auth.userId,
      actorRole: context.membershipRole,
      amountPaise,
      reason: parsed.data.reason,
      calculationId: parsed.data.calculationId ?? null,
      requestId: getRequestId(request),
    };

    const wrapped = await withIdempotency(
      {
        scope: "interest_waiver",
        key: request.headers.get("idempotency-key") ?? undefined,
        userId: context.auth.userId,
        societyId: context.societyId,
        requestPayload: {
          societyId: input.societyId,
          billId: input.billId,
          calculationId: input.calculationId ?? null,
          amountPaise: input.amountPaise,
          reason: input.reason,
        },
        treatResultAsFailure: (result) => !result.ok,
      },
      () => interestService.waive(input)
    );

    if (!wrapped.result.ok) {
      return apiError(wrapped.result.message, wrapped.result.status);
    }

    return apiSuccess(
      { ...wrapped.result.data, replayed: wrapped.replayed },
      "Interest waiver recorded.",
      200
    );
  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      return apiError(error.message, 409);
    }

    console.error("Interest waiver error:", error);

    return apiError("Internal server error.", 500);
  }
}
