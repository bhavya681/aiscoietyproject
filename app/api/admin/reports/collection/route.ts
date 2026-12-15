import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getSocietyContext, hasSocietyPermission } from "@/app/lib/society";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const isAdmin = hasSocietyPermission(context.membershipRole, "view_financials");

    if (!isAdmin) {
      return apiError("Financial reporting access required.", 403);
    }

    const societyId = context.societyId;

    if (!isValidObjectId(societyId)) {
      return apiError("Invalid society ID.", 400);
    }

    const collectionResult = await Bill.aggregate([
      { $match: { societyId: new Types.ObjectId(societyId) } },
      {
        $group: {
          _id: null,
          totalBilledPaise: { $sum: { $add: ["$principalPaise", "$interestPaise", "$penaltyPaise"] } },
          totalCollectedPaise: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise", "$paidPenaltyPaise"] } },
          totalOutstandingPaise: { $sum: "$outstandingPaise" },
        },
      },
    ]);

    const collection = collectionResult[0] || { totalBilledPaise: 0, totalCollectedPaise: 0, totalOutstandingPaise: 0 };
    const collectionRate = collection.totalBilledPaise > 0
      ? Math.round((collection.totalCollectedPaise / collection.totalBilledPaise) * 10000) / 100
      : 0;

    return apiSuccess(
      {
        totalBilledPaise: collection.totalBilledPaise,
        totalCollectedPaise: collection.totalCollectedPaise,
        totalOutstandingPaise: collection.totalOutstandingPaise,
        collectionRate,
      },
      "Collection report retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Collection report error:", error);
    return apiError("Internal server error.", 500);
  }
}
