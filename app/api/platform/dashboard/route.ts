import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import Bill from "@/app/models/Bill";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestWaiver from "@/app/models/InterestWaiver";
import AuditLog from "@/app/models/AuditLog";
import Maintenance from "@/app/models/Maintenance";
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
      `platform-dashboard:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const [
      societiesCount,
      usersCount,
      activeMembersAgg,
      billsAgg,
      paymentsAgg,
      interestCalcsCount,
      waiversCount,
      auditLogsCount,
      maintenanceAgg,
      usersByRoleAgg,
      societiesByStatusAgg,
    ] = await Promise.all([
      Society.countDocuments(),
      User.countDocuments(),
      Membership.aggregate([
        { $match: { status: "active" } },
        { $group: { _id: null, total: { $sum: 1 } } },
      ]),
      Bill.aggregate([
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
        { $match: { status: "success", reversedAt: null, reversalReference: { $in: [null, ""] } } },
        { $group: { _id: null, total: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
      ]),
      InterestCalculation.countDocuments({ status: "active" }),
      InterestWaiver.countDocuments(),
      AuditLog.countDocuments(),
      Maintenance.aggregate([
        { $match: { billId: null } },
        { $group: { _id: null, total: { $sum: 1 }, open: { $sum: { $cond: [{ $ne: ["$status", "paid"] }, 1, 0] } } } },
      ]),
      User.aggregate([
        { $group: { _id: "$role", count: { $sum: 1 } } },
      ]),
      Society.aggregate([
        { $group: { _id: "$monthlyMaintenance", count: { $sum: 1 } } },
      ]),
    ]);

    const activeMembers = activeMembersAgg[0]?.total || 0;
    const bills = billsAgg[0] || { total: 0, billedPaise: 0, collectedPaise: 0, outstandingPaise: 0, interestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0 };
    const payments = paymentsAgg[0] || { total: 0, amountPaise: 0 };
    const maintenance = maintenanceAgg[0] || { total: 0, open: 0 };

    const interestDuePaise = Math.max(0, bills.interestPaise - bills.paidInterestPaise - bills.waivedInterestPaise);

    const usersByRole = usersByRoleAgg.reduce((acc, r) => {
      acc[r._id] = r.count;
      return acc;
    }, {} as Record<string, number>);

    return apiSuccess(
      {
        overview: {
          totalSocieties: societiesCount,
          totalUsers: usersCount,
          activeMembers,
          totalBills: bills.total,
          totalBilled: formatINRFromPaise(bills.billedPaise),
          totalCollected: formatINRFromPaise(bills.collectedPaise),
          totalOutstanding: formatINRFromPaise(bills.outstandingPaise),
          totalPayments: payments.total,
          totalPaymentsAmount: formatINRFromPaise(payments.amountPaise),
          interestCalculations: interestCalcsCount,
          interestWaivers: waiversCount,
          interestDue: formatINRFromPaise(interestDuePaise),
          interestTotal: formatINRFromPaise(bills.interestPaise),
          interestPaid: formatINRFromPaise(bills.paidInterestPaise),
          interestWaived: formatINRFromPaise(bills.waivedInterestPaise),
          auditLogs: auditLogsCount,
          legacyMaintenance: {
            total: maintenance.total,
            open: maintenance.open,
          },
        },
        usersByRole,
        societiesByStatus: societiesByStatusAgg.map(s => ({ maintenance: s._id, count: s.count })),
      },
      "Platform dashboard retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform dashboard error:", error);
    return apiError("Internal server error.", 500);
  }
}