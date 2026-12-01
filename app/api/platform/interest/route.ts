import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestConfig from "@/app/models/InterestConfig";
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
      `platform-interest:${context.auth.userId}`,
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

    const societyFilter: Record<string, unknown> = {};
    if (societyId) societyFilter._id = new Types.ObjectId(societyId);

    const [societies, globalInterestAgg, interestCalcsAgg, configsAgg] = await Promise.all([
      Society.find(societyFilter).select("_id name slug").lean(),
      Bill.aggregate([
        { $match: societyId ? { societyId: new Types.ObjectId(societyId) } : {} },
        {
          $group: {
            _id: null,
            totalInterestPaise: { $sum: "$interestPaise" },
            paidInterestPaise: { $sum: "$paidInterestPaise" },
            waivedInterestPaise: { $sum: "$waivedInterestPaise" },
            outstandingInterestPaise: {
              $sum: {
                $max: [
                  0,
                  { $subtract: ["$interestPaise", { $add: ["$paidInterestPaise", "$waivedInterestPaise"] }] },
                ],
              },
            },
          },
        },
      ]),
      InterestCalculation.aggregate([
        { $match: { status: "active", ...(societyId ? { societyId: new Types.ObjectId(societyId) } : {}) } },
        { $group: { _id: "$societyId", count: { $sum: 1 }, totalInterestPaise: { $sum: "$interestPaise" } } },
      ]),
      InterestConfig.aggregate([
        { $match: societyId ? { societyId: new Types.ObjectId(societyId) } : {} },
        { $group: { _id: "$societyId", count: { $sum: 1 }, latestVersion: { $max: "$version" } } },
      ]),
    ]);

    const globalInterest = globalInterestAgg[0] || { totalInterestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0, outstandingInterestPaise: 0 };
    const interestDuePaise = Math.max(0, globalInterest.totalInterestPaise - globalInterest.paidInterestPaise - globalInterest.waivedInterestPaise);

    const societyInterestMap = new Map(
      interestCalcsAgg.map((c) => [
        String(c._id),
        { count: c.count, totalInterest: formatINRFromPaise(c.totalInterestPaise) },
      ])
    );

    const societyConfigMap = new Map(
      configsAgg.map((c) => [String(c._id), { count: c.count, latestVersion: c.latestVersion }])
    );

    const societyDetails = societies.map((s) => {
      const interest = societyInterestMap.get(String(s._id)) || { count: 0, totalInterest: "₹0" };
      const configs = societyConfigMap.get(String(s._id)) || { count: 0, latestVersion: 0 };
      return {
        _id: String(s._id),
        name: s.name,
        slug: s.slug,
        interestCalculations: interest.count,
        totalInterestGenerated: interest.totalInterest,
        interestConfigCount: configs.count,
        latestConfigVersion: configs.latestVersion,
      };
    });

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const calcFilter: Record<string, unknown> = { status: "active" };
    if (societyId) calcFilter.societyId = new Types.ObjectId(societyId);

    const [calculations, calcTotal] = await Promise.all([
      InterestCalculation.find(calcFilter)
        .sort({ calculationTimestamp: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .select("societyId billId userId calculationReference periodStart periodEnd asOfDate interestPaise formulaVersion status actorId reason requestId calculationTimestamp createdAt")
        .lean(),
      InterestCalculation.countDocuments(calcFilter),
    ]);

    const calcSocietyIds = [...new Set(calculations.map((c) => String(c.societyId)))];
    const calcBillIds = [...new Set(calculations.map((c) => String(c.billId)))];
    const calcUserIds = [...new Set(calculations.map((c) => String(c.userId)))];
    const calcActorIds = [...new Set(calculations.map((c) => String(c.actorId)))];

    const [calcSocieties, calcBills, calcUsers, calcActors] = await Promise.all([
      Society.find({ _id: { $in: calcSocietyIds } }).select("_id name slug").lean(),
      Bill.find({ _id: { $in: calcBillIds } }).select("_id billNumber").lean(),
      User.find({ _id: { $in: calcUserIds } }).select("_id name email").lean(),
      User.find({ _id: { $in: calcActorIds } }).select("_id name email").lean(),
    ]);

    const calcSocietyMap = new Map(calcSocieties.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
    const calcBillMap = new Map(calcBills.map(b => [String(b._id), b.billNumber]));
    const calcUserMap = new Map(calcUsers.map(u => [String(u._id), { name: u.name, email: u.email }]));
    const calcActorMap = new Map(calcActors.map(u => [String(u._id), { name: u.name, email: u.email }]));

    const serializedCalculations = calculations.map((c) => ({
      _id: String(c._id),
      society: calcSocietyMap.get(String(c.societyId)) || { name: "Unknown", slug: "unknown" },
      bill: { _id: String(c.billId), billNumber: calcBillMap.get(String(c.billId)) || "—" },
      user: calcUserMap.get(String(c.userId)) || { name: "Unknown", email: "unknown" },
      calculationReference: c.calculationReference,
      periodStart: c.periodStart,
      periodEnd: c.periodEnd,
      asOfDate: c.asOfDate,
      interestGenerated: formatINRFromPaise(c.interestPaise),
      formulaVersion: c.formulaVersion,
      status: c.status,
      actor: calcActorMap.get(String(c.actorId)) || { name: "Unknown", email: "unknown" },
      reason: c.reason ?? "",
      requestId: c.requestId ?? "",
      calculationTimestamp: c.calculationTimestamp,
      createdAt: c.createdAt,
    }));

    return apiSuccess(
      {
        summary: {
          totalInterestGenerated: formatINRFromPaise(globalInterest.totalInterestPaise),
          totalInterestPaid: formatINRFromPaise(globalInterest.paidInterestPaise),
          totalInterestWaived: formatINRFromPaise(globalInterest.waivedInterestPaise),
          totalInterestOutstanding: formatINRFromPaise(interestDuePaise),
          activeCalculations: interestCalcsAgg.reduce((sum, c) => sum + c.count, 0),
        },
        societies: societyDetails,
        calculations: {
          list: serializedCalculations,
          total: calcTotal,
          page: parsed.data.page,
          limit: parsed.data.limit,
        },
      },
      "Interest monitoring data retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform interest error:", error);
    return apiError("Internal server error.", 500);
  }
}