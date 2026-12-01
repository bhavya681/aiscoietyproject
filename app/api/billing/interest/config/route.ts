import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { parseBasisPoints } from "@/app/lib/interestMath";
import { interestService } from "@/app/lib/interestService";
import { getRequestId } from "@/app/lib/requestContext";
import { getSocietyContext, requireSocietyAdmin } from "@/app/lib/society";
import { interestConfigSchema } from "@/app/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const configs = await interestService.listConfigs({
      societyId: result.context.societyId,
      actorId: result.context.auth.userId,
    });

    if (!configs.ok) {
      return apiError(configs.message, configs.status);
    }

    return apiSuccess(
      { configurations: configs.data },
      "Interest configurations retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("List interest configurations error:", error);

    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rawBody = await request.json().catch(() => null);
    const parsed = interestConfigSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid interest configuration.",
        400
      );
    }

    const result = await interestService.createConfig({
      societyId: context.societyId,
      actorId: context.auth.userId,
      actorRole: context.membershipRole,
      annualRateBasisPoints: parseBasisPoints(parsed.data.annualRatePercent),
      effectiveFrom: parsed.data.effectiveFrom,
      effectiveTo: parsed.data.effectiveTo ?? null,
      gracePeriodDays: parsed.data.gracePeriodDays,
      dayCountConvention: parsed.data.dayCountConvention,
      roundingPolicy: parsed.data.roundingPolicy,
      description: parsed.data.description,
      reason: parsed.data.reason,
      requestId: getRequestId(request),
    });

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    return apiSuccess(
      { configuration: result.data },
      "Interest configuration created.",
      result.status
    );
  } catch (error) {
    console.error("Create interest configuration error:", error);

    return apiError("Internal server error.", 500);
  }
}
