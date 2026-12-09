import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import Maintenance from "@/app/models/Maintenance";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Payment from "@/app/models/Payment";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      if (result.status === 409) {
        return apiSuccess({ history: [] }, "No active society.", 200);
      }

      return apiError(result.message, result.status);
    }

    const { context } = result;

    await connectDB();

    const activeFlatId = context.account.activeFlatId;
    const activeFlatApproved = activeFlatId
      ? await FlatMemberAssociation.exists({
          societyId: context.societyId,
          userId: context.auth.userId,
          flatId: activeFlatId,
          status: "approved",
        })
      : false;

    const history = await Maintenance.find({
      userId: context.auth.userId,
      societyId: context.societyId,
      ...(activeFlatApproved ? { flatId: activeFlatId } : {}),
    })
      .sort({ createdAt: -1 })
      .lean();

    const maintenanceIds = history.map((record) => record._id);
    const payments = maintenanceIds.length
      ? await Payment.find({
          maintenanceId: { $in: maintenanceIds },
          userId: context.auth.userId,
          societyId: context.societyId,
          status: "success",
        })
          .sort({ createdAt: -1 })
          .select("_id maintenanceId")
          .lean()
      : [];
    const paymentByMaintenance = new Map<string, string>();
    for (const payment of payments) {
      const maintenanceId = String(payment.maintenanceId);
      if (!paymentByMaintenance.has(maintenanceId)) {
        paymentByMaintenance.set(maintenanceId, String(payment._id));
      }
    }

    return apiSuccess(
      {
        history: history.map((record) => ({
          ...record,
          paymentId: paymentByMaintenance.get(String(record._id)) ?? null,
        })),
      },
      "Maintenance history fetched.",
      200
    );
  } catch (error) {
    console.error("Maintenance history error:", error);

    return apiError("Internal server error.", 500);
  }
}
