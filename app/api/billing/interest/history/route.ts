import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { interestService } from "@/app/lib/interestService";
import { getSocietyContext } from "@/app/lib/society";
import { interestHistoryQuerySchema } from "@/app/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = interestHistoryQuerySchema.safeParse(query);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid interest history request.",
        400
      );
    }

    const history = await interestService.history({
      societyId: result.context.societyId,
      billId: parsed.data.billId,
      actorId: result.context.auth.userId,
      actorRole: result.context.membershipRole,
    });

    if (!history.ok) {
      return apiError(history.message, history.status);
    }

    const start = (parsed.data.page - 1) * parsed.data.limit;
    const end = start + parsed.data.limit;

    return apiSuccess(
      {
        calculations: history.data.calculations.slice(start, end),
        waivers: history.data.waivers.slice(start, end),
        total: history.data.calculations.length,
        page: parsed.data.page,
        limit: parsed.data.limit,
      },
      "Interest history retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Interest history error:", error);

    return apiError("Internal server error.", 500);
  }
}
