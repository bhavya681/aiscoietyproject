import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { lockExpiredFinancialPeriods, ensureFinancialPeriodsExist } from "@/app/lib/financialPeriodLocking";
import { getRequestId } from "@/app/lib/requestContext";

export async function POST(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `financial-period-lock:${context.auth.userId}`,
      5,
      60 * 60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const body = await request.json().catch(() => ({}));
    const societyId = body.societyId as string | undefined;

    if (societyId) {
      await ensureFinancialPeriodsExist(societyId);
    }

    const result = await lockExpiredFinancialPeriods();

    return apiSuccess(
      result,
      `Financial period locking completed. Locked ${result.lockedCount} periods.`,
      200
    );
  } catch (error) {
    console.error("Financial period locking error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `financial-period-status:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { searchParams } = new URL(request.url);
    const societyId = searchParams.get("societyId");
    const status = searchParams.get("status");
    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "50", 10), 100);

    const { default: FinancialPeriod } = await import("@/app/models/FinancialPeriod");

    const filter: Record<string, unknown> = {};
    if (societyId) {
      if (!/^[a-fA-F0-9]{24}$/.test(societyId)) {
        return apiError("Invalid societyId.", 400);
      }
      filter.societyId = societyId;
    }
    if (status) filter.status = status;

    const skip = (page - 1) * limit;

    const [periods, total] = await Promise.all([
      FinancialPeriod.find(filter)
        .sort({ periodEnd: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      FinancialPeriod.countDocuments(filter),
    ]);

    return apiSuccess(
      {
        periods,
        total,
        page,
        limit,
      },
      "Financial periods retrieved.",
      200
    );
  } catch (error) {
    console.error("Get financial periods error:", error);
    return apiError("Internal server error.", 500);
  }
}
