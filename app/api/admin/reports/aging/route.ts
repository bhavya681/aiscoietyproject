import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getSocietyContext, hasSocietyPermission } from "@/app/lib/society";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";

type AgingBucket = {
  bucket: string;
  count: number;
  amountPaise: number;
};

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

    const now = new Date();

    const agingResult = await Bill.aggregate([
      {
        $match: {
          societyId: new Types.ObjectId(societyId),
          status: { $in: ["issued", "partially_paid", "overdue"] },
          outstandingPaise: { $gt: 0 },
        },
      },
      {
        $project: {
          outstandingPaise: 1,
          dueDate: 1,
          daysOverdue: {
            $divide: [
              { $subtract: [now, "$dueDate"] },
              1000 * 60 * 60 * 24,
            ],
          },
        },
      },
      {
        $bucket: {
          groupBy: "$daysOverdue",
          boundaries: [0, 30, 60, 90, 180, 365, Infinity],
          default: "365+",
          output: {
            count: { $sum: 1 },
            amountPaise: { $sum: "$outstandingPaise" },
          },
        },
      },
      {
        $project: {
          _id: 0,
          bucket: {
            $switch: {
              branches: [
                { case: { $eq: ["$_id", 0] }, then: "Current (0-30 days)" },
                { case: { $eq: ["$_id", 30] }, then: "31-60 days" },
                { case: { $eq: ["$_id", 60] }, then: "61-90 days" },
                { case: { $eq: ["$_id", 90] }, then: "91-180 days" },
                { case: { $eq: ["$_id", 180] }, then: "181-365 days" },
                { case: { $eq: ["$_id", 365] }, then: "365+ days" },
              ],
              default: "365+ days",
            },
          },
          count: 1,
          amountPaise: 1,
        },
      },
      { $sort: { bucket: 1 } },
    ]);

    const buckets: AgingBucket[] = agingResult.map((b) => ({
      bucket: b.bucket,
      count: b.count,
      amountPaise: b.amountPaise,
    }));

    return apiSuccess({ buckets }, "Aging report retrieved successfully.", 200);
  } catch (error) {
    console.error("Aging report error:", error);
    return apiError("Internal server error.", 500);
  }
}
