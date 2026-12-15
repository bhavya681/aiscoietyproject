import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getSocietyContext, hasSocietyPermission } from "@/app/lib/society";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";
import User from "@/app/models/User";

type MemberOutstanding = {
  _id: string;
  name: string;
  email: string;
  flat: string;
  totalOutstandingPaise: number;
  overdueCount: number;
  oldestDueDate: string | null;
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

    const membersResult = await Membership.aggregate([
      { $match: { societyId: new Types.ObjectId(societyId), status: "active" } },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
          pipeline: [{ $project: { name: 1, email: 1 } }],
        },
      },
      { $unwind: "$user" },
      {
        $project: {
          userId: 1,
          name: "$user.name",
          email: "$user.email",
          flat: 1,
        },
      },
    ]);

    const userIds = membersResult.map((m) => m.userId);

    const billsResult = await Bill.aggregate([
      {
        $match: {
          societyId: new Types.ObjectId(societyId),
          userId: { $in: userIds },
          status: { $in: ["issued", "partially_paid", "overdue"] },
          outstandingPaise: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: "$userId",
          totalOutstandingPaise: { $sum: "$outstandingPaise" },
          overdueCount: {
            $sum: { $cond: [{ $eq: ["$status", "overdue"] }, 1, 0] },
          },
          oldestDueDate: { $min: "$dueDate" },
        },
      },
    ]);

    const billsMap = new Map(
      billsResult.map((b) => [String(b._id), b])
    );

    const members: MemberOutstanding[] = membersResult.map((member) => {
      const billData = billsMap.get(String(member.userId));
      return {
        _id: String(member.userId),
        name: member.name,
        email: member.email,
        flat: member.flat || "",
        totalOutstandingPaise: billData?.totalOutstandingPaise ?? 0,
        overdueCount: billData?.overdueCount ?? 0,
        oldestDueDate: billData?.oldestDueDate
          ? new Date(billData.oldestDueDate).toISOString()
          : null,
      };
    });

    members.sort((a, b) => b.totalOutstandingPaise - a.totalOutstandingPaise);

    return apiSuccess({ members }, "Member outstanding report retrieved successfully.", 200);
  } catch (error) {
    console.error("Member outstanding report error:", error);
    return apiError("Internal server error.", 500);
  }
}
