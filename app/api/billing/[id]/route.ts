import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getBill } from "@/app/lib/billingService";
import { isValidObjectId } from "@/app/lib/auth";
import { canManageSociety, getSocietyContext } from "@/app/lib/society";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid bill id.", 400);
    }

    const bill = await getBill({
      societyId: context.societyId,
      billId: id,
      userId: canManageSociety(context.membershipRole)
        ? undefined
        : context.auth.userId,
    });

    if (!bill) {
      return apiError("Bill not found.", 404);
    }

    return apiSuccess({ bill }, "Bill retrieved successfully.", 200);
  } catch (error) {
    console.error("Get bill error:", error);

    return apiError("Internal server error.", 500);
  }
}
