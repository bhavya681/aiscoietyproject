import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

interface ReversalFilter {
  societyId?: Types.ObjectId;
  _id?: Types.ObjectId;
  reversedBy?: Types.ObjectId;
  reversedAt?: { $gte?: Date; $lte?: Date };
  $or?: Array<{ reversedAt: { $ne: null } } | { reversalReference: { $ne: string } }>;
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-reversals:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const societyId = request.nextUrl.searchParams.get("society");
    const paymentId = request.nextUrl.searchParams.get("payment");
    const actorId = request.nextUrl.searchParams.get("actor");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");
    const allocationId = request.nextUrl.searchParams.get("allocation");

    const allocationFilter: ReversalFilter = {
      $or: [
        { reversedAt: { $ne: null } },
        { reversalReference: { $ne: "" } },
      ],
    };
    if (societyId && isValidObjectId(societyId)) allocationFilter.societyId = new Types.ObjectId(societyId);
    if (allocationId && isValidObjectId(allocationId)) allocationFilter._id = new Types.ObjectId(allocationId);
    if (actorId && isValidObjectId(actorId)) allocationFilter.reversedBy = new Types.ObjectId(actorId);
    if (fromDate || toDate) {
      allocationFilter.reversedAt = {};
      if (fromDate) allocationFilter.reversedAt.$gte = new Date(fromDate);
      if (toDate) allocationFilter.reversedAt.$lte = new Date(toDate);
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [allocations, total] = await Promise.all([
      PaymentAllocation.find(allocationFilter)
        .sort({ reversedAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      PaymentAllocation.countDocuments(allocationFilter),
    ]);

    const societyIds = [...new Set(allocations.map((a) => String(a.societyId)))];
    const paymentIds = [...new Set(allocations.map((a) => String(a.paymentId)))];
    const billIds = [...new Set(allocations.map((a) => String(a.billId)))];
    const userIds = [...new Set(allocations.map((a) => String(a.userId)))];
    const actorIds = [...new Set(allocations.map((a) => String(a.reversedBy)).filter(Boolean))];

    const [societies, payments, bills, users, actors] = await Promise.all([
      Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
      Payment.find({ _id: { $in: paymentIds } }).select("_id transactionId").lean(),
      Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
      User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
      User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
    ]);

    const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
    const paymentMap = new Map(payments.map(p => [String(p._id), p.transactionId]));
    const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
    const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));
    const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

    const serializedReversals = allocations.map((a) => ({
      _id: String(a._id),
      society: societyMap.get(String(a.societyId)) || { name: "Unknown", slug: "unknown" },
      allocation: {
        _id: String(a._id),
        principal: formatINRFromPaise(a.principalPaise),
        interest: formatINRFromPaise(a.interestPaise),
        total: formatINRFromPaise(a.totalPaise),
      },
      payment: {
        _id: String(a.paymentId),
        transactionId: paymentMap.get(String(a.paymentId)) || "—",
      },
      bill: { _id: String(a.billId), billNumber: billMap.get(String(a.billId)) || "—" },
      user: userMap.get(String(a.userId)) || { name: "Unknown", email: "unknown" },
      reversedAt: a.reversedAt,
      reversalReason: a.reversalReason ?? "",
      reversalReference: a.reversalReference ?? "",
      reversedBy: actorMap.get(String(a.reversedBy)) || { name: "Unknown", email: "unknown" },
      createdAt: a.createdAt,
    }));

    return apiSuccess(
      {
        reversals: {
          list: serializedReversals,
          total,
          page: parsed.data.page,
          limit: parsed.data.limit,
        },
      },
      "Reversals retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform reversals error:", error);
    return apiError("Internal server error.", 500);
  }
}