import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { interestService } from "@/app/lib/interestService";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getSocietyContext } from "@/app/lib/society";
import { interestPreviewSchema } from "@/app/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const rate = await checkRateLimit(
      `interest-preview:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many preview requests. Please try again later.", 429);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = interestPreviewSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid interest preview request.",
        400
      );
    }

    const preview = await interestService.preview({
      societyId: context.societyId,
      billId: parsed.data.billId,
      actorId: context.auth.userId,
      actorRole: context.membershipRole,
      asOfDate: parsed.data.asOfDate,
    });

    if (!preview.ok) {
      return apiError(preview.message, preview.status);
    }

    return apiSuccess(preview.data, "Interest preview prepared.", 200);
  } catch (error) {
    console.error("Interest preview error:", error);

    return apiError("Internal server error.", 500);
  }
}
