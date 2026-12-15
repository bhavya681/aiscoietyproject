import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { listBills } from "@/app/lib/billingService";
import { getSocietyContext, hasSocietyPermission } from "@/app/lib/society";
import { paginationSchema } from "@/app/lib/validation";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const showAll = query.all === "1" || query.all === "true";
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success && !showAll) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const billingPeriod = request.nextUrl.searchParams.get("billingPeriod");
    const status = request.nextUrl.searchParams.get("status");
    const requestedUserId = request.nextUrl.searchParams.get("userId");
    const isAdmin = hasSocietyPermission(context.membershipRole, "view_financials");
    const activeFlatApproved = !isAdmin && context.account.activeFlatId
      ? await FlatMemberAssociation.exists({
          societyId: context.societyId,
          userId: context.auth.userId,
          flatId: context.account.activeFlatId,
          status: "approved",
        })
      : false;

    if (requestedUserId && !isValidObjectId(requestedUserId)) {
      return apiError("Invalid userId.", 400);
    }

    if (requestedUserId && !isAdmin && requestedUserId !== context.auth.userId) {
      return apiError("You can only view your own bills.", 403);
    }

    const listOptions: {
      societyId: string;
      userId?: string;
      flatId?: string;
      billingPeriod?: string;
      status?: string;
      all?: boolean;
      page?: number;
      limit?: number;
    } = {
      societyId: context.societyId,
      userId: isAdmin ? requestedUserId ?? undefined : context.auth.userId,
      flatId: activeFlatApproved ? context.account.activeFlatId ?? undefined : undefined,
      billingPeriod: billingPeriod ?? undefined,
      status: status ?? undefined,
    };

    if (showAll) {
      listOptions.all = true;
    } else {
      listOptions.page = parsed.data!.page;
      listOptions.limit = parsed.data!.limit;
    }

    const bills = await listBills(listOptions);

    return apiSuccess(bills, "Bills retrieved successfully.", 200);
  } catch (error) {
    console.error("List bills error:", error);

    return apiError("Internal server error.", 500);
  }
}
