import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { paginationSchema } from "@/app/lib/validation";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

function safePaise(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : 0;
}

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
    if (societyId) {
      if (!isValidObjectId(societyId)) return apiError("Invalid society id.", 400);
      filter.societyId = new Types.ObjectId(societyId);
    }
    if (status) filter.status = status;
    if (reference) filter.billNumber = { $regex: reference, $options: "i" };
    if (fromDate || toDate) {
      if (fromDate && Number.isNaN(Date.parse(fromDate))) {
        return apiError("Invalid fromDate.", 400);
      }
      if (toDate && Number.isNaN(Date.parse(toDate))) {
        return apiError("Invalid toDate.", 400);
      }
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

    const societyIds = [...new Set(
      bills
        .map((bill) => String(bill.societyId ?? ""))
        .filter(isValidObjectId)
    )];
    const userIds = [...new Set(
      bills
        .map((bill) => String(bill.userId ?? ""))
        .filter(isValidObjectId)
    )];
    const [societies, memberships, users] = await Promise.all([
      societyIds.length
        ? Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean()
        : [],
      societyIds.length && userIds.length
        ? Membership.find({ societyId: { $in: societyIds }, userId: { $in: userIds } })
            .select("societyId userId flat")
            .lean()
        : [],
      userIds.length
        ? User.find({ _id: { $in: userIds } }).select("_id name email").lean()
        : [],
    ]);

    const societyMap = new Map(societies.map((society) => [String(society._id), society]));
    const userMap = new Map(users.map((user) => [String(user._id), user]));
    const flatMap = new Map(memberships.map((membership) => [`${membership.societyId}:${membership.userId}`, membership.flat ?? ""]));

    const serialized = bills.map((bill) => {
      const society = societyMap.get(String(bill.societyId));
      const user = userMap.get(String(bill.userId));
      return {
        _id: String(bill._id),
        billNumber: String(bill.billNumber ?? ""),
        society: society ? { _id: String(society._id), name: society.name, slug: society.slug } : null,
        user: user ? { _id: String(user._id), name: user.name, email: user.email } : null,
        flat: flatMap.get(`${String(bill.societyId ?? "")}:${String(bill.userId ?? "")}`) ?? String(bill.flat ?? ""),
        billingPeriod: String(bill.billingPeriod ?? ""),
        financialYear: String(bill.financialYear ?? ""),
        amount: formatINRFromPaise(safePaise(bill.principalPaise)),
        principalPaise: safePaise(bill.principalPaise),
        paidPrincipalPaise: safePaise(bill.paidPrincipalPaise),
        outstandingPrincipalPaise: safePaise(bill.outstandingPrincipalPaise),
        interestPaise: safePaise(bill.interestPaise),
        paidInterestPaise: safePaise(bill.paidInterestPaise),
        waivedInterestPaise: safePaise(bill.waivedInterestPaise),
        penaltyPaise: safePaise(bill.penaltyPaise),
        paidPenaltyPaise: safePaise(bill.paidPenaltyPaise),
        waivedPenaltyPaise: safePaise(bill.waivedPenaltyPaise),
        outstandingPaise: safePaise(bill.outstandingPaise),
        totalPayablePaise: safePaise(bill.totalPayablePaise),
        status: String(bill.status ?? "issued"),
        paymentStatus: String(bill.paymentStatus ?? "unpaid"),
        dueDate: bill.dueDate ?? null,
        issueDate: bill.issueDate ?? null,
        reason: String(bill.reason ?? ""),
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
