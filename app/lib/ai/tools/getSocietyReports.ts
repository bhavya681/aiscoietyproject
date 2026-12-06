import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { Types } from "mongoose";

import { connectDB } from "@/app/lib/mongodb";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";

import { getToolUser } from "../toolContext";

/**
 * Read-only admin tool: society-level billing/report totals for the active society.
 * Only owners/admins of the active society can access this.
 */
export const getSocietyReportsTool = tool(
  async (_input, config) => {
    const user = getToolUser(config);

    if (!user) {
      return { success: false as const, error: "UNAUTHORIZED", message: "No authenticated user was supplied to this tool." };
    }

    if (!user.societyId) {
      return { success: false as const, error: "NO_SOCIETY", message: "No active society selected." };
    }

    await connectDB();

    const membership = await Membership.findOne({ userId: user.userId, societyId: user.societyId, status: "active" }).select("role").lean();
    const role = (membership as { role?: string } | null)?.role;
    if (role !== "owner" && role !== "admin") {
      return { success: false as const, error: "FORBIDDEN", message: "Only society admins can view society reports." };
    }

    const societyObjectId = new Types.ObjectId(user.societyId);
    const rows = await Bill.aggregate([
      { $match: { societyId: societyObjectId } },
      {
        $group: {
          _id: "$billingPeriod",
          billedPaise: { $sum: { $add: [{ $ifNull: ["$principalPaise", 0] }, { $ifNull: ["$interestPaise", 0] }, { $ifNull: ["$penaltyPaise", 0] }] } },
          collectedPaise: { $sum: { $add: [{ $ifNull: ["$paidPrincipalPaise", 0] }, { $ifNull: ["$paidInterestPaise", 0] }, { $ifNull: ["$paidPenaltyPaise", 0] }] } },
          outstandingPaise: { $sum: { $ifNull: ["$outstandingPaise", 0] } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 12 },
    ]);

    const totals = rows.reduce(
      (acc, r) => ({
        billedPaise: acc.billedPaise + Number(r.billedPaise || 0),
        collectedPaise: acc.collectedPaise + Number(r.collectedPaise || 0),
        outstandingPaise: acc.outstandingPaise + Number(r.outstandingPaise || 0),
        count: acc.count + Number(r.count || 0),
      }),
      { billedPaise: 0, collectedPaise: 0, outstandingPaise: 0, count: 0 }
    );

    return {
      success: true as const,
      currency: "INR",
      totals: {
        billed: totals.billedPaise / 100,
        collected: totals.collectedPaise / 100,
        outstanding: totals.outstandingPaise / 100,
        billCount: totals.count,
      },
      byPeriod: rows.map((r) => ({
        period: String(r._id ?? ""),
        billed: Number(r.billedPaise || 0) / 100,
        collected: Number(r.collectedPaise || 0) / 100,
        outstanding: Number(r.outstandingPaise || 0) / 100,
        billCount: Number(r.count || 0),
      })),
    };
  },
  {
    name: "get_society_reports",
    description:
      "For society admins/owners only: get society billing report totals (billed, collected, outstanding) and recent period breakdown. Use for questions like 'show society reports/charts totals', 'how much collected this month', 'outstanding bills summary'.",
    schema: z.object({}),
  }
);
