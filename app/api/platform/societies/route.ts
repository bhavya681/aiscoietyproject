import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-societies:${context.auth.userId}`,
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

    const search = request.nextUrl.searchParams.get("search")?.trim();
    const status = request.nextUrl.searchParams.get("status");

    const filter: Record<string, unknown> = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { slug: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [rows, total] = await Promise.all([
      Society.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .select("name slug address monthlyMaintenance createdAt")
        .lean(),
      Society.countDocuments(filter),
    ]);

    const societyIds = rows.map((s) => s._id);

    const [memberCounts, billCounts, paymentCounts, ownerIds] = await Promise.all([
      Membership.aggregate([
        { $match: { societyId: { $in: societyIds }, status: "active" } },
        { $group: { _id: "$societyId", count: { $sum: 1 } } },
      ]),
      Bill.aggregate([
        { $match: { societyId: { $in: societyIds } } },
        { $group: { _id: "$societyId", count: { $sum: 1 }, outstanding: { $sum: "$outstandingPaise" } } },
      ]),
      Payment.aggregate([
        { $match: { societyId: { $in: societyIds }, status: "success", reversedAt: null, reversalReference: { $in: [null, ""] } } },
        { $group: { _id: "$societyId", total: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
      ]),
      Society.find({ _id: { $in: societyIds } }).select("createdBy").lean(),
    ]);

    const ownerIdSet = new Set(ownerIds.map(o => String(o.createdBy)));
    const owners = await User.find({ _id: { $in: [...ownerIdSet] } }).select("_id name email").lean();
    const ownerMap = new Map(owners.map(o => [String(o._id), { name: o.name, email: o.email }]));

    const memberMap = new Map(memberCounts.map((m) => [String(m._id), m.count]));
    const billMap = new Map(billCounts.map((b) => [String(b._id), { count: b.count, outstanding: b.outstanding }]));
    const paymentMap = new Map(paymentCounts.map((p) => [String(p._id), { total: p.total, amountPaise: p.amountPaise }]));

    const societies = rows.map((s) => {
      const id = String(s._id);
      const owner = ownerMap.get(String(s.createdBy));
      return {
        _id: id,
        name: s.name,
        slug: s.slug,
        address: s.address ?? "",
        monthlyMaintenance: s.monthlyMaintenance ?? 0,
        createdAt: s.createdAt,
        owner: owner ? { _id: String(s.createdBy), name: owner.name, email: owner.email } : null,
        memberCount: memberMap.get(id) || 0,
        billCount: billMap.get(id)?.count || 0,
        outstandingPaise: billMap.get(id)?.outstanding || 0,
        outstanding: formatINRFromPaise(billMap.get(id)?.outstanding || 0),
        paymentCount: paymentMap.get(id)?.total || 0,
        paymentAmount: formatINRFromPaise(paymentMap.get(id)?.amountPaise || 0),
      };
    });

    return apiSuccess(
      {
        societies,
        total,
        page: parsed.data.page,
        limit: parsed.data.limit,
      },
      "Societies retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform societies error:", error);
    return apiError("Internal server error.", 500);
  }
}