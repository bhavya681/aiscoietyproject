import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { paginationSchema } from "@/app/lib/validation";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);
    if (!gate.ok) return gate.response;

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);
    if (!parsed.success) return apiError("Invalid pagination parameters.", 400);

    const societyId = request.nextUrl.searchParams.get("society");
    const status = request.nextUrl.searchParams.get("status");
    const reference = request.nextUrl.searchParams.get("reference");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");

    const filter: Record<string, unknown> = {};
    if (societyId) filter.societyId = societyId;
    if (status) filter.status = status;
    if (reference) filter.billNumber = { $regex: reference, $options: "i" };
    if (fromDate || toDate) {
      filter.dueDate = {
        ...(fromDate ? { $gte: new Date(fromDate) } : {}),
        ...(toDate ? { $lte: new Date(toDate) } : {}),
      };
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;
    const [bills, total] = await Promise.all([
      Bill.find(filter)
        .sort({ dueDate: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      Bill.countDocuments(filter),
    ]);

    const societyIds = [...new Set(bills.map((bill) => String(bill.societyId)).filter(Boolean))];
    const userIds = [...new Set(bills.map((bill) => String(bill.userId)).filter(Boolean))];
    const [societies, memberships, users] = await Promise.all([
      Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
      Membership.find({ societyId: { $in: societyIds }, userId: { $in: userIds } })
        .select("societyId userId flat")
        .lean(),
      User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
    ]);

    const societyMap = new Map(societies.map((society) => [String(society._id), society]));
    const userMap = new Map(users.map((user) => [String(user._id), user]));
    const flatMap = new Map(memberships.map((membership) => [`${membership.societyId}:${membership.userId}`, membership.flat ?? ""]));

    const serialized = bills.map((bill) => {
      const society = societyMap.get(String(bill.societyId));
      const user = userMap.get(String(bill.userId));
      return {
        _id: String(bill._id),
        billNumber: bill.billNumber,
        society: society ? { _id: String(society._id), name: society.name, slug: society.slug } : null,
        user: user ? { _id: String(user._id), name: user.name, email: user.email } : null,
        flat: flatMap.get(`${bill.societyId}:${bill.userId}`) ?? "",
        billingPeriod: bill.billingPeriod,
        financialYear: bill.financialYear,
        amount: formatINRFromPaise(bill.principalPaise),
        principalPaise: bill.principalPaise,
        paidPrincipalPaise: bill.paidPrincipalPaise,
        outstandingPrincipalPaise: bill.outstandingPrincipalPaise,
        interestPaise: bill.interestPaise,
        paidInterestPaise: bill.paidInterestPaise,
        waivedInterestPaise: bill.waivedInterestPaise,
        penaltyPaise: bill.penaltyPaise,
        paidPenaltyPaise: bill.paidPenaltyPaise,
        waivedPenaltyPaise: bill.waivedPenaltyPaise,
        outstandingPaise: bill.outstandingPaise,
        totalPayablePaise: bill.totalPayablePaise,
        status: bill.status,
        paymentStatus: bill.paymentStatus,
        dueDate: bill.dueDate,
        issueDate: bill.issueDate,
        reason: bill.reason ?? "",
        createdAt: bill.createdAt,
        updatedAt: bill.updatedAt,
      };
    });

    return apiSuccess(
      { bills: serialized, total, page: parsed.data.page, limit: parsed.data.limit },
      "Platform bills retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform bills error:", error);
    return apiError("Internal server error.", 500);
  }
}
