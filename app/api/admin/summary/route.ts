import type { NextRequest } from "next/server";
import { Types } from "mongoose";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { normalizeLegacyAmountResult } from "@/app/lib/legacyMoney";
import { sumPaise } from "@/app/lib/money";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requireSocietyPermission } from "@/app/lib/society";
import AuditLog from "@/app/models/AuditLog";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import { activePaymentFilter } from "@/app/lib/paymentStatus";

export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "view_financials");

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `admin-summary:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many summary requests. Please try again later.", 429);
    }

    const societyObjectId = new Types.ObjectId(context.societyId);

    const [memberCount, maintenanceRows, billGroups, auditCount] =
      await Promise.all([
        Membership.countDocuments({
          societyId: societyObjectId,
          status: "active",
        }),
        Maintenance.find({
          societyId: societyObjectId,
          billId: null,
        })
          .select("pendingAmount status")
          .lean(),
        Bill.aggregate([
          { $match: { societyId: societyObjectId } },
          {
            $group: {
              _id: null,
              bills: { $sum: 1 },
              billedPaise: {
                $sum: {
                  $add: [
                    { $ifNull: ["$principalPaise", 0] },
                    { $ifNull: ["$interestPaise", 0] },
                  ],
                },
              },
              paidPaise: {
                $sum: {
                  $add: [
                    { $ifNull: ["$paidPrincipalPaise", 0] },
                    { $ifNull: ["$paidInterestPaise", 0] },
                  ],
                },
              },
              outstandingPrincipalPaise: {
                $sum: { $ifNull: ["$outstandingPrincipalPaise", 0] },
              },
              interestPaise: { $sum: { $ifNull: ["$interestPaise", 0] } },
              paidInterestPaise: {
                $sum: { $ifNull: ["$paidInterestPaise", 0] },
              },
              waivedInterestPaise: {
                $sum: { $ifNull: ["$waivedInterestPaise", 0] },
              },
            },
          },
        ]),
        AuditLog.countDocuments({ societyId: societyObjectId }),
      ]);

    const openMaintenance = maintenanceRows.filter((row) => {
      const record = row as { status?: string };

      return record.status !== "paid";
    });
    const invalidLegacyRows: string[] = [];
    const maintenanceOutstandingPaise = sumPaise(
      openMaintenance.map((row, index) => {
        const result = normalizeLegacyAmountResult(
          (row as { pendingAmount?: unknown }).pendingAmount
        );

        if (!result.ok) {
          invalidLegacyRows.push(`row-${index}:${result.reason}`);
          return 0;
        }

        return result.paise;
      })
    );

    const totals = (billGroups[0] ?? {}) as Record<string, unknown>;
    const number = (value: unknown) =>
      typeof value === "number" ? value : Number(value ?? 0);
    const outstandingInterestPaise = Math.max(
      0,
      number(totals.interestPaise) -
        number(totals.paidInterestPaise) -
        number(totals.waivedInterestPaise)
    );

    return apiSuccess(
      {
        members: memberCount,
        maintenance: {
          total: maintenanceRows.length,
          open: openMaintenance.length,
          outstandingPaise: maintenanceOutstandingPaise,
          invalidLegacyRows,
        },
        bills: {
          total: number(totals.bills),
          billedPaise: number(totals.billedPaise),
          collectedPaise: number(totals.paidPaise),
          outstandingPaise:
            number(totals.outstandingPrincipalPaise) +
            outstandingInterestPaise,
          interestPaise: number(totals.interestPaise),
          interestDuePaise: outstandingInterestPaise,
          waivedInterestPaise: number(totals.waivedInterestPaise),
        },
        auditLogs: auditCount,
      },
      "Admin summary retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Admin summary error:", error);

    return apiError("Internal server error.", 500);
  }
}
