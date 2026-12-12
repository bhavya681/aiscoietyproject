import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestWaiver from "@/app/models/InterestWaiver";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

interface PaymentStatusStat {
  _id: string;
  count: number;
  amountPaise: number;
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-analytics:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");
    const societyId = request.nextUrl.searchParams.get("society");

    const dateFilter: Record<string, unknown> = {};
    if (fromDate) dateFilter.$gte = new Date(fromDate);
    if (toDate) dateFilter.$lte = new Date(toDate);

const societyFilter = societyId && isValidObjectId(societyId) ? { societyId: new Types.ObjectId(societyId) } : {};

    // Split into two Promise.all calls to avoid tuple length limit
    const [
      societyGrowth,
      userGrowth,
      collectionEfficiency,
      paymentSuccessRate,
      overdueRatio,
      interestTrends,
      waiverTrends,
      reversalTrends,
      activeSocietiesTrend,
    ] = await Promise.all([
      Society.aggregate([
        { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      User.aggregate([
        { $match: { createdAt: { ...dateFilter } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Bill.aggregate([
        { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
        {
          $group: {
            _id: null,
            totalBilledPaise: { $sum: { $add: [{ $ifNull: ["$principalPaise", 0] }, { $ifNull: ["$interestPaise", 0] }] } },
            totalCollectedPaise: { $sum: { $add: [{ $ifNull: ["$paidPrincipalPaise", 0] }, { $ifNull: ["$paidInterestPaise", 0] }] } },
            totalOutstandingPaise: { $sum: "$outstandingPaise" },
          },
        },
      ]),
      Payment.aggregate<PaymentStatusStat>([
        { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amountPaise: { $sum: "$amountPaise" },
          },
        },
      ]),
      Bill.aggregate([
        { $match: { ...societyFilter, status: { $in: ["issued", "partially_paid", "overdue"] } } },
        {
          $group: {
            _id: null,
            overdueCount: { $sum: { $cond: [{ $eq: ["$status", "overdue"] }, 1, 0] } },
            totalCount: { $sum: 1 },
            overdueAmountPaise: { $sum: { $cond: [{ $eq: ["$status", "overdue"] }, "$outstandingPaise", 0] } },
            totalOutstandingPaise: { $sum: "$outstandingPaise" },
          },
        },
      ]),
      InterestCalculation.aggregate([
        { $match: { ...societyFilter, status: "active", calculationTimestamp: { ...dateFilter, $ne: null } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$calculationTimestamp" } },
            count: { $sum: 1 },
            totalInterestPaise: { $sum: "$interestPaise" },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      InterestWaiver.aggregate([
        { $match: { ...societyFilter, createdAt: { ...dateFilter } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            count: { $sum: 1 },
            totalWaivedPaise: { $sum: "$amountPaise" },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Payment.aggregate([
        { $match: { ...societyFilter, reversedAt: { ...dateFilter, $ne: null } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$reversedAt" } },
            count: { $sum: 1 },
            totalReversedPaise: { $sum: "$amountPaise" },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Society.aggregate([
        { $match: societyFilter },
        {
          $lookup: {
            from: "memberships",
            localField: "_id",
            foreignField: "societyId",
            as: "memberships",
            pipeline: [{ $match: { status: "active" } }],
          },
        },
        {
          $lookup: {
            from: "bills",
            localField: "_id",
            foreignField: "societyId",
            as: "bills",
            pipeline: [
              { $match: { status: { $in: ["issued", "partially_paid", "overdue", "paid"] } } },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  collected: { $sum: { $add: [{ $ifNull: ["$paidPrincipalPaise", 0] }, { $ifNull: ["$paidInterestPaise", 0] }] } },
                  outstanding: { $sum: "$outstandingPaise" },
                },
              },
            ],
          },
        },
        {
          $project: {
            _id: 1,
            name: 1,
            slug: 1,
            memberCount: { $size: "$memberships" },
            billCount: { $size: "$bills" },
            collected: { $ifNull: [{ $arrayElemAt: ["$bills.collected", 0] }, 0] },
            outstanding: { $ifNull: [{ $arrayElemAt: ["$bills.outstanding", 0] }, 0] },
          },
        },
      ]),
    ]);

    const [societyComparison] = await Promise.all([
      Society.aggregate([
        { $match: societyFilter },
        {
          $lookup: {
            from: "memberships",
            localField: "_id",
            foreignField: "societyId",
            as: "memberships",
            pipeline: [{ $match: { status: "active" } }],
          },
        },
        {
          $lookup: {
            from: "bills",
            localField: "_id",
            foreignField: "societyId",
            as: "bills",
            pipeline: [
              { $match: { status: { $in: ["issued", "partially_paid", "overdue", "paid"] } } },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  collected: { $sum: { $add: [{ $ifNull: ["$paidPrincipalPaise", 0] }, { $ifNull: ["$paidInterestPaise", 0] }] } },
                  outstanding: { $sum: "$outstandingPaise" },
                },
              },
            ],
          },
        },
        {
          $project: {
            _id: 1,
            name: 1,
            slug: 1,
            memberCount: { $size: "$memberships" },
            billCount: { $size: "$bills" },
            collected: { $ifNull: [{ $arrayElemAt: ["$bills.collected", 0] }, 0] },
            outstanding: { $ifNull: [{ $arrayElemAt: ["$bills.outstanding", 0] }, 0] },
          },
        },
      ]),
    ]);

    const collection = collectionEfficiency[0] || { totalBilledPaise: 0, totalCollectedPaise: 0, totalOutstandingPaise: 0 };
    const collectionRate = collection.totalBilledPaise > 0
      ? Math.round((collection.totalCollectedPaise / collection.totalBilledPaise) * 10000) / 100
      : 0;

    const paymentStats = paymentSuccessRate.reduce((acc, p: PaymentStatusStat) => {
      acc[p._id] = { count: p.count, amount: formatINRFromPaise(p.amountPaise) };
      return acc;
    }, {} as Record<string, { count: number; amount: string }>);

    const totalPayments = Object.values(paymentStats).reduce((sum, p) => sum + p.count, 0);
    const successfulPayments = paymentStats.success?.count || 0;
    const successRate = totalPayments > 0 ? Math.round((successfulPayments / totalPayments) * 10000) / 100 : 0;

    const overdue = overdueRatio[0] || { overdueCount: 0, totalCount: 0, overdueAmountPaise: 0, totalOutstandingPaise: 0 };
    const overduePercentage = overdue.totalCount > 0 ? Math.round((overdue.overdueCount / overdue.totalCount) * 10000) / 100 : 0;

    const societyComparisonData = societyComparison?.[0] || [];
    return apiSuccess(
      {
        societyGrowth: societyGrowth.map(s => ({ month: s._id, count: s.count })),
        userGrowth: userGrowth.map(u => ({ month: u._id, count: u.count })),
        collectionEfficiency: {
          totalBilled: formatINRFromPaise(collection.totalBilledPaise),
          totalCollected: formatINRFromPaise(collection.totalCollectedPaise),
          totalOutstanding: formatINRFromPaise(collection.totalOutstandingPaise),
          collectionRate: `${collectionRate}%`,
        },
        paymentSuccessRate: {
          total: totalPayments,
          successful: successfulPayments,
          failed: paymentStats.failed?.count || 0,
          pending: paymentStats.pending?.count || 0,
          reversed: paymentStats.reversed?.count || 0,
          successRate: `${successRate}%`,
        },
        overdueRatio: {
          overdueCount: overdue.overdueCount,
          totalCount: overdue.totalCount,
          overdueAmount: formatINRFromPaise(overdue.overdueAmountPaise),
          totalOutstanding: formatINRFromPaise(overdue.totalOutstandingPaise),
          overduePercentage: `${overduePercentage}%`,
        },
        interestTrends: interestTrends.map(i => ({ month: i._id, calculations: i.count, totalInterest: formatINRFromPaise(i.totalInterestPaise) })),
        waiverTrends: waiverTrends.map(w => ({ month: w._id, count: w.count, totalWaived: formatINRFromPaise(w.totalWaivedPaise) })),
        reversalTrends: reversalTrends.map(r => ({ month: r._id, count: r.count, totalReversed: formatINRFromPaise(r.totalReversedPaise) })),
        activeSocietiesTrend: activeSocietiesTrend,
        societyComparison: societyComparisonData.map((s: { _id: Types.ObjectId; name: string; slug: string; memberCount: number; billCount: number; collected?: number; outstanding?: number }) => ({
          _id: String(s._id),
          name: s.name,
          slug: s.slug,
          memberCount: s.memberCount,
          billCount: s.billCount,
          collected: formatINRFromPaise(s.collected || 0),
          outstanding: formatINRFromPaise(s.outstanding || 0),
        })),
      },
      "Analytics retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform analytics error:", error);
    return apiError("Internal server error.", 500);
  }
}
