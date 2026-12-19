import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { generateBills, generateSocietyBill } from "@/app/lib/billingService";
import {
  IdempotencyConflictError,
  withIdempotency,
} from "@/app/lib/idempotency";
import { rupeesToPaise } from "@/app/lib/money";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getRequestId } from "@/app/lib/requestContext";
import { requireSocietyPermission } from "@/app/lib/society";
import { generateBillsSchema } from "@/app/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `billing:${context.auth.userId}`,
      10,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many billing requests. Please try again later.", 429);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = generateBillsSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid billing request.",
        400
      );
    }

    const dueDate = new Date(parsed.data.dueDate);

    if (Number.isNaN(dueDate.getTime())) {
      return apiError("Invalid due date.", 400);
    }

    const input = {
      societyId: context.societyId,
      societySlug: context.society.slug,
      billingPeriod: parsed.data.billingPeriod,
      amountPaise:
        parsed.data.amount !== undefined
          ? rupeesToPaise(parsed.data.amount)
          : 0,
      dueDate,
      creatorId: context.auth.userId,
      userIds: parsed.data.userIds ?? parsed.data.memberIds,
      preview: parsed.data.preview,
      reason: parsed.data.reason,
      societyLevel: parsed.data.societyLevel,
      pricingPlanId: parsed.data.pricingPlanId,
      usePricing: parsed.data.usePricing,
      pricingDate: parsed.data.pricingDate ? new Date(parsed.data.pricingDate) : undefined,
      requestId: getRequestId(request),
    };

    const wrapped = await withIdempotency(
      {
        scope: "billing_generate",
        key: request.headers.get("idempotency-key") ?? undefined,
        userId: context.auth.userId,
        societyId: context.societyId,
        // The request id is generated per call and must not take part in the
        // idempotency hash, otherwise a retry with the same key never replays.
        requestPayload: {
          societyId: input.societyId,
          billingPeriod: input.billingPeriod,
          amountPaise: input.amountPaise,
          dueDate: input.dueDate.toISOString(),
          reason: input.reason,
          userIds: input.userIds ? [...input.userIds].sort() : [],
          preview: input.preview,
          societyLevel: input.societyLevel,
          pricingPlanId: input.pricingPlanId ?? null,
          usePricing: input.usePricing ?? null,
        },
        treatResultAsFailure: (result) => !result.ok,
      },
      () => (input.societyLevel ? generateSocietyBill(input) : generateBills(input))
    );

    return apiSuccess(
      { ...wrapped.result, replayed: wrapped.replayed, idempotencyKey: wrapped.key },
      wrapped.result.preview
        ? "Bill preview prepared."
        : "Bill generation completed.",
      200
    );
  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      return apiError(error.message, 409);
    }

    if (error instanceof RangeError) {
      return apiError(error.message, 400);
    }

    const err = error as { name?: string; code?: number; message?: string; errors?: Record<string, { message?: string }> };
    if (err?.code === 11000) {
      return apiError("A bill already exists for this billing period.", 409);
    }
    if (err?.name === "ValidationError") {
      const msg = Object.values(err.errors ?? {})[0]?.message || err.message || "Invalid billing data.";
      return apiError(msg, 400);
    }

    console.error("Bill generation error:", error);

    return apiError("Internal server error.", 500);
  }
}
