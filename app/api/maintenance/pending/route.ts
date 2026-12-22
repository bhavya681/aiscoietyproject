import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import Maintenance from "@/app/models/Maintenance";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    // A resident who has not joined a society yet simply has nothing due.
    if (!result.ok) {
      if (result.status === 409) {
        return apiSuccess(
          {
            totalPending: 0,
            monthlyAmount: 0,
            nextDueDate: null,
            maintenance: [],
          },
          "No active society.",
          200
        );
      }

      return apiError(result.message, result.status);
    }

    const { context } = result;

    await connectDB();

    // Every approved flat the user belongs to counts toward their pending dues,
    // so a resident with multiple flats in the same society sees all of them.
    const associations = await FlatMemberAssociation.find({
      societyId: context.societyId,
      userId: context.auth.userId,
      status: "approved",
    })
      .populate({
        path: "flatId",
        populate: [
          { path: "buildingId", select: "name" },
          { path: "wingId", select: "name" },
        ],
      })
      .lean();

    const flatIds = associations
      .map((item) => item.flatId && typeof item.flatId === "object"
        ? (item.flatId as { _id: unknown })._id
        : item.flatId)
      .filter(Boolean);

    const maintenance = await Maintenance.find({
      userId: context.auth.userId,
      societyId: context.societyId,
      status: { $in: ["pending", "overdue"] },
      ...(flatIds.length ? { flatId: { $in: flatIds } } : {}),
    })
      .populate({
        path: "flatId",
        populate: [
          { path: "buildingId", select: "name" },
          { path: "wingId", select: "name" },
        ],
      })
      .sort({ dueDate: 1 })
      .lean();

    const flatById = new Map(
      associations.map((item) => [
        item.flatId && typeof item.flatId === "object"
          ? String((item.flatId as { _id: unknown })._id)
          : String(item.flatId),
        item.flatId,
      ])
    );

    const records = maintenance.map((record) => {
      const flat =
        record.flatId && typeof record.flatId === "object"
          ? record.flatId
          : flatById.get(String(record.flatId));
      const building = flat?.buildingId
        ? typeof flat.buildingId === "object"
          ? String((flat.buildingId as { name?: string }).name ?? "")
          : ""
        : "";
      const wing = flat?.wingId
        ? typeof flat.wingId === "object"
          ? String((flat.wingId as { name?: string }).name ?? "")
          : ""
        : "";

      return {
        _id: String(record._id),
        userId: String(record.userId),
        monthlyAmount: Number(record.monthlyAmount ?? 0),
        pendingAmount: Number(record.pendingAmount ?? 0),
        dueDate: record.dueDate ? record.dueDate.toISOString() : "",
        status: (record.status ?? "pending") as "pending" | "paid" | "overdue",
        paidAt: record.paidAt ? record.paidAt.toISOString() : null,
        paymentMethod: record.paymentMethod ?? null,
        createdAt: record.createdAt ? record.createdAt.toISOString() : null,
        flatId: record.flatId && typeof record.flatId === "object"
          ? String((record.flatId as { _id: unknown })._id)
          : record.flatId
          ? String(record.flatId)
          : null,
        flatNumber:
          typeof record.flatId === "object" && record.flatId && "number" in record.flatId
            ? String((record.flatId as { number?: string }).number ?? "")
            : null,
        buildingName: building || null,
        wingName: wing || null,
      };
    });

    const totalPending = records.reduce(
      (total, record) => total + record.pendingAmount,
      0
    );

    const nextDue = records[0]?.dueDate ?? null;
    const monthlyAmount = records[0]?.monthlyAmount ?? 0;

    return apiSuccess(
      {
        totalPending,
        monthlyAmount,
        nextDueDate: nextDue,
        maintenance: records,
      },
      "Pending maintenance fetched.",
      200
    );
  } catch (error) {
    console.error("Pending maintenance error:", error);

    return apiError("Internal server error.", 500);
  }
}
