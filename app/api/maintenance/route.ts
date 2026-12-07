import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import Maintenance from "@/app/models/Maintenance";

interface MaintenanceItem {
  _id: string;
  amount: number;
  pendingAmount: number;
  dueDate: string;
  status: "pending" | "paid" | "overdue";
  userId: { _id: string; name: string; email: string } | null;
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const { searchParams } = new URL(request.url);
    const all = searchParams.get("all") === "true";

    await connectDB();

    const filter: Record<string, unknown> = {
      societyId: context.societyId,
    };
    if (!all) {
      filter.userId = context.auth.userId;
    }

    const rows = await Maintenance.find(filter)
      .populate("userId", "name email")
      .sort({ dueDate: -1 })
      .lean();

    const maintenance: MaintenanceItem[] = rows.map((row) => ({
      _id: String(row._id),
      amount: Number(row.monthlyAmount ?? 0),
      pendingAmount: Number(row.pendingAmount ?? 0),
      dueDate: row.dueDate ? row.dueDate.toISOString() : "",
      status: row.status as "pending" | "paid" | "overdue",
      userId: row.userId
        ? {
            _id: String((row.userId as { _id: unknown })._id),
            name: String((row.userId as { name?: string }).name ?? ""),
            email: String((row.userId as { email?: string }).email ?? ""),
          }
        : null,
    }));

    return apiSuccess({ maintenance }, "Maintenance fetched.", 200);
  } catch (error) {
    console.error("Get maintenance error:", error);
    return apiError("Internal server error.", 500);
  }
}
