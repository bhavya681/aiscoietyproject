import type { NextRequest } from "next/server";
import { Types } from "mongoose";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyPermission } from "@/app/lib/society";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";

type ChartPoint = {
  period: string;
  billed: number;
  collected: number;
  outstanding: number;
};

export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "view_financials");

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const societyObjectId = new Types.ObjectId(context.societyId);

    const [billRows, maintenanceRows] = await Promise.all([
      Bill.aggregate([
        { $match: { societyId: societyObjectId } },
        {
          $group: {
            _id: "$billingPeriod",
            billed: {
              $sum: {
                $add: [
                  { $ifNull: ["$principalPaise", 0] },
                  { $ifNull: ["$interestPaise", 0] },
                  { $ifNull: ["$penaltyPaise", 0] },
                ],
              },
            },
            collected: {
              $sum: {
                $add: [
                  { $ifNull: ["$paidPrincipalPaise", 0] },
                  { $ifNull: ["$paidInterestPaise", 0] },
                  { $ifNull: ["$paidPenaltyPaise", 0] },
                ],
              },
            },
            outstanding: {
              $sum: { $ifNull: ["$outstandingPaise", 0] },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Maintenance.find({
        societyId: context.societyId,
      }).lean(),
    ]);

    const billPoints: Record<string, ChartPoint> = {};

    for (const row of billRows) {
      const period = String(row._id ?? "");
      billPoints[period] = {
        period,
        billed: Number(row.billed ?? 0),
        collected: Number(row.collected ?? 0),
        outstanding: Number(row.outstanding ?? 0),
      };
    }

    // Add maintenance records grouped by due date month
    for (const m of maintenanceRows) {
      const dueDate = m.dueDate ? new Date(m.dueDate) : null;
      const period = dueDate
        ? `${dueDate.getUTCFullYear()}-${String(dueDate.getUTCMonth() + 1).padStart(2, "0")}`
        : "Maintenance";

      if (!billPoints[period]) {
        billPoints[period] = { period, billed: 0, collected: 0, outstanding: 0 };
      }

      const amountPaise = Number(m.monthlyAmount ?? 0) * 100;
      const pendingPaise = Number(m.pendingAmount ?? 0) * 100;

      billPoints[period].billed += amountPaise;
      billPoints[period].outstanding += pendingPaise;

      if (m.status === "paid") {
        billPoints[period].collected += amountPaise;
        billPoints[period].outstanding -= pendingPaise;
      }
    }

    const points: ChartPoint[] = Object.values(billPoints).sort((a, b) =>
      a.period.localeCompare(b.period)
    );

    const totals = points.reduce(
      (acc, p) => ({
        billed: acc.billed + p.billed,
        collected: acc.collected + p.collected,
        outstanding: acc.outstanding + p.outstanding,
      }),
      { billed: 0, collected: 0, outstanding: 0 }
    );

    return apiSuccess(
      {
        points,
        totals,
        positive: totals.collected,
        negative: totals.outstanding,
        incoming: totals.billed,
        outgoing: totals.collected,
      },
      "Chart data retrieved.",
      200
    );
  } catch (error) {
    console.error("Admin charts error:", error);

    return apiError("Internal server error.", 500);
  }
}
