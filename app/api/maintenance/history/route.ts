import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import Maintenance from "@/app/models/Maintenance";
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

    // Include every approved flat of the user so a multi-flat resident sees the
    // complete ledger instead of only their active flat.
    const history = await Maintenance.find({
      userId: context.auth.userId,
      societyId: context.societyId,
    })
      .populate({
        path: "flatId",
        populate: [
          { path: "buildingId", select: "name" },
          { path: "wingId", select: "name" },
        ],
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
        history: history.map((record) => {
          const flat =
            record.flatId && typeof record.flatId === "object" ? record.flatId : null;
          return {
            ...record,
            flatId:
              record.flatId && typeof record.flatId === "object"
                ? String((record.flatId as { _id: unknown })._id)
                : record.flatId
                ? String(record.flatId)
                : null,
            flatNumber: flat ? String((flat as { number?: string }).number ?? "") : null,
            buildingName:
              flat && flat.buildingId && typeof flat.buildingId === "object"
                ? String((flat.buildingId as { name?: string }).name ?? "")
                : null,
            wingName:
              flat && flat.wingId && typeof flat.wingId === "object"
                ? String((flat.wingId as { name?: string }).name ?? "")
                : null,
            paymentId: paymentByMaintenance.get(String(record._id)) ?? null,
          };
        }),
      },
      "Maintenance history fetched.",
      200
    );
  } catch (error) {
    console.error("Maintenance history error:", error);

    return apiError("Internal server error.", 500);
  }
}
