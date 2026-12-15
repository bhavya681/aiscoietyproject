import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyPermission } from "@/app/lib/society";
import Bill from "@/app/models/Bill";
import Payment from "@/app/models/Payment";
import InterestWaiver from "@/app/models/InterestWaiver";
import PenaltyCharge from "@/app/models/PenaltyCharge";
import Maintenance from "@/app/models/Maintenance";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "view_financials");

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const societyId = context.societyId;

    const now = new Date();
    const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);

    const [
      billsAgg,
      paymentsAgg,
      waiversAgg,
      reversalsAgg,
      penaltiesAgg,
      maintenanceAgg,
      monthlyAgg,
    ] = await Promise.all([
      Bill.aggregate([
        { $match: { societyId, createdAt: { $gte: twelveMonthsAgo } } },
        {
          $group: {
            _id: null,
            totalBilled: { $sum: { $add: ["$principalPaise", "$interestPaise", "$penaltyPaise"] } },
            totalCollected: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise", "$paidPenaltyPaise"] } },
            totalOutstanding: { $sum: "$outstandingPaise" },
            billsCount: { $sum: 1 },
            billedPrincipal: { $sum: "$principalPaise" },
            billedInterest: { $sum: "$interestPaise" },
            billedPenalty: { $sum: "$penaltyPaise" },
            collectedPrincipal: { $sum: "$paidPrincipalPaise" },
            collectedInterest: { $sum: "$paidInterestPaise" },
            collectedPenalty: { $sum: "$paidPenaltyPaise" },
          },
        },
      ]),
      Payment.aggregate([
        {
          $match: {
            societyId,
            status: "success",
            reversedAt: null,
            reversalReference: { $in: [null, ""] },
            createdAt: { $gte: twelveMonthsAgo },
          },
        },
        {
          $group: {
            _id: null,
            totalAmount: { $sum: "$amountPaise" },
            count: { $sum: 1 },
          },
        },
      ]),
      InterestWaiver.aggregate([
        { $match: { societyId, createdAt: { $gte: twelveMonthsAgo } } },
        { $group: { _id: null, totalWaived: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
      ]),
      Payment.aggregate([
        {
          $match: {
            societyId,
            reversedAt: { $ne: null },
            createdAt: { $gte: twelveMonthsAgo },
          },
        },
        { $group: { _id: null, totalReversed: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
      ]),
      PenaltyCharge.aggregate([
        { $match: { societyId, createdAt: { $gte: twelveMonthsAgo } } },
        { $group: { _id: null, totalPenalties: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
      ]),
      Maintenance.aggregate([
        { $match: { societyId, createdAt: { $gte: twelveMonthsAgo } } },
        {
          $group: {
            _id: null,
            totalBilled: { $sum: { $multiply: ["$monthlyAmount", 100] } },
            totalCollected: { $sum: { $multiply: [{ $subtract: [{ $multiply: ["$monthlyAmount", 100] }, "$pendingAmount"] }, 100] } },
            count: { $sum: 1 },
          },
        },
      ]),
      Bill.aggregate([
        { $match: { societyId, createdAt: { $gte: twelveMonthsAgo } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            incoming: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise", "$paidPenaltyPaise"] } },
            outgoing: { $sum: { $add: ["$waivedInterestPaise", "$waivedPenaltyPaise"] } },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
      ]),
    ]);

    const bills = billsAgg[0] || {
      totalBilled: 0,
      totalCollected: 0,
      totalOutstanding: 0,
      billsCount: 0,
      billedPrincipal: 0,
      billedInterest: 0,
      billedPenalty: 0,
      collectedPrincipal: 0,
      collectedInterest: 0,
      collectedPenalty: 0,
    };

    const payments = paymentsAgg[0] || { totalAmount: 0, count: 0 };
    const waivers = waiversAgg[0] || { totalWaived: 0, count: 0 };
    const reversals = reversalsAgg[0] || { totalReversed: 0, count: 0 };
    const penalties = penaltiesAgg[0] || { totalPenalties: 0, count: 0 };
    const maintenance = maintenanceAgg[0] || { totalBilled: 0, totalCollected: 0, count: 0 };

    const monthlyData = [];
    for (let i = 11; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const monthName = date.toLocaleString("en-IN", { month: "short", year: "2-digit" });

      const monthData = monthlyAgg.find(
        (m) => m._id.year === date.getFullYear() && m._id.month === date.getMonth() + 1
      );

      const incoming = monthData?.incoming ?? 0;
      const outgoing = monthData?.outgoing ?? 0;

      monthlyData.push({
        month: monthName,
        monthKey,
        incoming,
        outgoing,
        net: incoming - outgoing,
      });
    }

    const incoming = {
      total: bills.totalCollected + maintenance.totalCollected,
      bills: bills.collectedPrincipal + bills.collectedInterest + bills.collectedPenalty,
      maintenance: maintenance.totalCollected,
      penalties: bills.collectedPenalty,
      interest: bills.collectedInterest,
    };

    const outgoing = {
      total: waivers.totalWaived + reversals.totalReversed,
      waivers: waivers.totalWaived,
      reversals: reversals.totalReversed,
      refunds: 0,
    };

    const net = incoming.total - outgoing.total;

    const summary = {
      incoming,
      outgoing,
      net,
      monthlyData,
    };

    return apiSuccess(summary, "Financial summary retrieved.", 200);
  } catch (error) {
    console.error("Financial summary error:", error);
    return apiError("Internal server error.", 500);
  }
}
