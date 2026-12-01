import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import InterestWaiver from "@/app/models/InterestWaiver";
import InterestCalculation from "@/app/models/InterestCalculation";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

interface WaiverFilter {
  societyId?: Types.ObjectId;
  actorId?: Types.ObjectId;
  createdAt?: { $gte?: Date; $lte?: Date };
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-waivers:${context.auth.userId}`,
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
    const status = request.nextUrl.searchParams.get("status");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");
    const actorId = request.nextUrl.searchParams.get("actor");

    const waiverFilter: WaiverFilter = {};
    if (societyId && isValidObjectId(societyId)) waiverFilter.societyId = new Types.ObjectId(societyId);
    if (actorId && isValidObjectId(actorId)) waiverFilter.actorId = new Types.ObjectId(actorId);
    if (fromDate || toDate) {
      waiverFilter.createdAt = {};
      if (fromDate) waiverFilter.createdAt.$gte = new Date(fromDate);
      if (toDate) waiverFilter.createdAt.$lte = new Date(toDate);
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [waivers, total, globalAgg] = await Promise.all([
      InterestWaiver.find(waiverFilter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      InterestWaiver.countDocuments(waiverFilter),
      InterestWaiver.aggregate([
        { $match: societyId && isValidObjectId(societyId) ? { societyId: new Types.ObjectId(societyId) } : {} },
        { $group: { _id: null, totalWaivedPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
      ]),
    ]);

    const global = globalAgg[0] || { totalWaivedPaise: 0, count: 0 };

    const societyIds = [...new Set(waivers.map((w) => String(w.societyId)))];
    const billIds = [...new Set(waivers.map((w) => String(w.billId)))];
    const userIds = [...new Set(waivers.map((w) => String(w.userId)))];
    const calculationIds = [...new Set(waivers.map((w) => String(w.calculationId)).filter(Boolean))];
    const actorIds = [...new Set(waivers.map((w) => String(w.actorId)))];

    const [societies, bills, users, calculations, actors] = await Promise.all([
      Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
      Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
      User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
      InterestCalculation.find({ _id: { $in: calculationIds } }).select("_id calculationReference").lean(),
      User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
    ]);

    const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
    const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
    const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));
    const calcMap = new Map(calculations.map(c => [String(c._id), c.calculationReference]));
    const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

    const serializedWaivers = waivers.map((w) => ({
      _id: String(w._id),
      society: societyMap.get(String(w.societyId)) || { name: "Unknown", slug: "unknown" },
      bill: { _id: String(w.billId), billNumber: billMap.get(String(w.billId)) || "—" },
      user: userMap.get(String(w.userId)) || { name: "Unknown", email: "unknown" },
      calculation: w.calculationId ? { _id: String(w.calculationId), reference: calcMap.get(String(w.calculationId)) || "—" } : null,
      amount: formatINRFromPaise(w.amountPaise),
      amountPaise: w.amountPaise,
      reason: w.reason ?? "",
      waiverReference: w.waiverReference ?? "",
      actor: actorMap.get(String(w.actorId)) || { name: "Unknown", email: "unknown" },
      requestId: w.requestId ?? "",
      createdAt: w.createdAt,
    }));

    return apiSuccess(
      {
        summary: {
          totalWaivers: global.count,
          totalWaivedAmount: formatINRFromPaise(global.totalWaivedPaise),
        },
        waivers: {
          list: serializedWaivers,
          total,
          page: parsed.data.page,
          limit: parsed.data.limit,
        },
      },
      "Waivers retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform waivers error:", error);
    return apiError("Internal server error.", 500);
  }
}