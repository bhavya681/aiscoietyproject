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
import InterestConfig from "@/app/models/InterestConfig";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import AuditLog from "@/app/models/AuditLog";
import User from "@/app/models/User";
import Society from "@/app/models/Society";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-society-detail:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid society ID.", 400);
    }

    const societyObjectId = new Types.ObjectId(id);

    const [society, membersAgg, billsAgg, paymentsAgg, interestCalcsAgg, waiversAgg, configs, auditLogsCount, maintenanceAgg] = await Promise.all([
      Society.findById(id).lean(),
      Membership.aggregate([
        { $match: { societyId: societyObjectId, status: "active" } },
        {
          $lookup: {
            from: "users",
            localField: "userId",
            foreignField: "_id",
            as: "user",
          },
        },
        { $unwind: "$user" },
        {
          $project: {
            _id: 1,
            role: 1,
            flat: 1,
            joinedAt: "$createdAt",
            "user._id": 1,
            "user.name": 1,
            "user.email": 1,
            "user.phone": 1,
          },
        },
        { $sort: { joinedAt: 1 } },
      ]),
      Bill.aggregate([
        { $match: { societyId: societyObjectId } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            billedPaise: { $sum: { $add: ["$principalPaise", "$interestPaise"] } },
            collectedPaise: { $sum: { $add: ["$paidPrincipalPaise", "$paidInterestPaise"] } },
            outstandingPaise: { $sum: "$outstandingPaise" },
            interestPaise: { $sum: "$interestPaise" },
            paidInterestPaise: { $sum: "$paidInterestPaise" },
            waivedInterestPaise: { $sum: "$waivedInterestPaise" },
          },
        },
      ]),
      Payment.aggregate([
        { $match: { societyId: societyObjectId, status: "success", reversedAt: null, reversalReference: { $in: [null, ""] } } },
        { $group: { _id: null, total: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
      ]),
      InterestCalculation.aggregate([
        { $match: { societyId: societyObjectId, status: "active" } },
        { $group: { _id: null, count: { $sum: 1 }, totalInterestPaise: { $sum: "$interestPaise" } } },
      ]),
      InterestWaiver.aggregate([
        { $match: { societyId: societyObjectId } },
        { $group: { _id: null, count: { $sum: 1 }, totalWaivedPaise: { $sum: "$amountPaise" } } },
      ]),
      InterestConfig.find({ societyId: societyObjectId })
        .sort({ version: 1 })
        .select("version effectiveFrom effectiveTo annualRateBasisPoints gracePeriodDays dayCountConvention roundingPolicy description createdBy createdAt")
        .lean(),
      AuditLog.countDocuments({ societyId: societyObjectId }),
      Maintenance.aggregate([
        { $match: { societyId: societyObjectId, billId: null } },
        { $group: { _id: null, total: { $sum: 1 }, open: { $sum: { $cond: [{ $ne: ["$status", "paid"] }, 1, 0] } } } },
      ]),
    ]);

    if (!society) {
      return apiError("Society not found.", 404);
    }

    const members = membersAgg.map(m => ({
      _id: String(m._id),
      role: m.role,
      flat: m.flat ?? "",
      joinedAt: m.joinedAt,
      user: {
        _id: String(m.user._id),
        name: m.user.name,
        email: m.user.email,
        phone: m.user.phone,
      },
    }));

    const bills = billsAgg[0] || { total: 0, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0, interestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0 };
    const payments = paymentsAgg[0] || { total: 0, amountPaise: 0 };
    const interestCalcs = interestCalcsAgg[0] || { count: 0, totalInterestPaise: 0 };
    const waivers = waiversAgg[0] || { count: 0, totalWaivedPaise: 0 };
    const maintenance = maintenanceAgg[0] || { total: 0, open: 0 };

    const interestDuePaise = Math.max(0, bills.interestPaise - bills.paidInterestPaise - bills.waivedInterestPaise);

    return apiSuccess(
      {
        society: {
          _id: String(society._id),
          name: society.name,
          slug: society.slug,
          address: society.address ?? "",
          monthlyMaintenance: society.monthlyMaintenance ?? 0,
          createdAt: society.createdAt,
        },
        members,
        summary: {
          memberCount: members.length,
          bills: {
            total: bills.total,
            billed: formatINRFromPaise(bills.billedPaise),
            collected: formatINRFromPaise(bills.collectedPaise),
            outstanding: formatINRFromPaise(bills.outstandingPaise),
            interestTotal: formatINRFromPaise(bills.interestPaise),
            interestPaid: formatINRFromPaise(bills.paidInterestPaise),
            interestWaived: formatINRFromPaise(bills.waivedInterestPaise),
            interestDue: formatINRFromPaise(interestDuePaise),
          },
          payments: {
            total: payments.total,
            amount: formatINRFromPaise(payments.amountPaise),
          },
          interestCalculations: {
            count: interestCalcs.count,
            totalInterest: formatINRFromPaise(interestCalcs.totalInterestPaise),
          },
          waivers: {
            count: waivers.count,
            totalWaived: formatINRFromPaise(waivers.totalWaivedPaise),
          },
          interestConfigs: configs.map(c => ({
            _id: String(c._id),
            version: c.version,
            effectiveFrom: c.effectiveFrom,
            effectiveTo: c.effectiveTo,
            annualRateBasisPoints: c.annualRateBasisPoints,
            gracePeriodDays: c.gracePeriodDays,
            dayCountConvention: c.dayCountConvention,
            roundingPolicy: c.roundingPolicy,
            description: c.description ?? "",
            createdBy: String(c.createdBy),
            createdAt: c.createdAt,
          })),
          auditLogsCount,
          maintenance: {
            total: maintenance.total,
            open: maintenance.open,
          },
        },
      },
      "Society details retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform society detail error:", error);
    return apiError("Internal server error.", 500);
  }
}