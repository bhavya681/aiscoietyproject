import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { listBills } from "@/app/lib/billingService";
import { canManageSociety, getSocietyContext } from "@/app/lib/society";
import { paginationSchema } from "@/app/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const billingPeriod = request.nextUrl.searchParams.get("billingPeriod");
    const status = request.nextUrl.searchParams.get("status");
    const requestedUserId = request.nextUrl.searchParams.get("userId");
    const isAdmin = canManageSociety(context.membershipRole);

    if (requestedUserId && !isValidObjectId(requestedUserId)) {
      return apiError("Invalid userId.", 400);
    }

    if (requestedUserId && !isAdmin && requestedUserId !== context.auth.userId) {
      return apiError("You can only view your own bills.", 403);
    }

    const bills = await listBills({
      societyId: context.societyId,
      userId: isAdmin ? requestedUserId ?? undefined : context.auth.userId,
      billingPeriod: billingPeriod ?? undefined,
      status: status ?? undefined,
      page: parsed.data.page,
      limit: parsed.data.limit,
    });

    return apiSuccess(bills, "Bills retrieved successfully.", 200);
  } catch (error) {
    console.error("List bills error:", error);

    return apiError("Internal server error.", 500);
  }
}
