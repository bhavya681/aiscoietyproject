import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { billingPeriodFromDate } from "@/app/lib/billingRules";
import Maintenance from "@/app/models/Maintenance";
import { writeAuditLog } from "@/app/lib/audit";
import {
  authorizeMaintenanceModification,
  MONTH_CUTOFF_MONTHS,
} from "@/app/lib/adminAccess";

type UpdateMaintenanceBody = {
  monthlyAmount?: number;
  pendingAmount?: number;
  dueDate?: string;
  status?: "pending" | "paid" | "overdue";
  paymentMethod?: string;
  amount?: number;
};

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid maintenance id.", 400);
    }

    const authz = await authorizeMaintenanceModification(request, id);

    if (!authz.ok) {
      return authz.response;
    }

    const { scope } = authz;

    const body = (await request.json().catch(() => null)) as
      | UpdateMaintenanceBody
      | null;

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const record = await Maintenance.findById(id).lean();

    if (!record) {
      return apiError("Maintenance record not found.", 404);
    }

    const societyId = String(record.societyId);

    if (scope === "society") {
      // Already verified society membership in authorizeMaintenanceModification.
    }

    const update: Record<string, unknown> = {};

    if (typeof body.monthlyAmount === "number" && body.monthlyAmount > 0) {
      update.monthlyAmount = body.monthlyAmount;
    }

    if (typeof body.pendingAmount === "number" && body.pendingAmount >= 0) {
      update.pendingAmount = body.pendingAmount;
    }

    if (typeof body.amount === "number" && body.amount > 0) {
      update.monthlyAmount = body.amount;
      update.pendingAmount = body.amount;
    }

    if (typeof body.dueDate === "string") {
      const parsed = new Date(body.dueDate);
      if (Number.isNaN(parsed.getTime())) {
        return apiError("Invalid dueDate.", 400);
      }
      update.dueDate = parsed;
    }

    if (typeof body.status === "string") {
      if (!["pending", "paid", "overdue"].includes(body.status)) {
        return apiError("Invalid status.", 400);
      }
      update.status = body.status;
      if (body.status === "paid" && !record.paidAt) {
        update.paidAt = new Date();
      }
    }

    if (typeof body.paymentMethod === "string") {
      update.paymentMethod = body.paymentMethod;
    }

    if (Object.keys(update).length === 0) {
      return apiError("No fields to update.", 400);
    }

    const { isPeriodLocked } = await import("@/app/lib/financialPeriodLocking");
    const due = update.dueDate ?? record.dueDate;
    const billingPeriod = billingPeriodFromDate(due as Date);
    const locked = await isPeriodLocked(societyId, billingPeriod);
    if (locked && scope === "society") {
      return apiError(
        "This financial period is locked. Contact platform administrator for modifications.",
        409
      );
    }

    const updated = await Maintenance.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return apiError("Maintenance record not found.", 404);
    }

    await writeAuditLog({
      societyId,
      actorId:
        scope === "platform" ? "platform-admin" : "society-admin",
      action: "maintenance.updated",
      entityType: "Maintenance",
      entityId: id,
      after: update,
    });

    return apiSuccess(
      {
        maintenance: {
          _id: String(updated._id),
          amount: Number(updated.monthlyAmount ?? 0),
          pendingAmount: Number(updated.pendingAmount ?? 0),
          dueDate: updated.dueDate ? new Date(updated.dueDate).toISOString() : "",
          status: updated.status,
          userId: updated.userId ? String(updated.userId) : null,
        },
        scope,
        monthWindowMonths: MONTH_CUTOFF_MONTHS,
      },
      "Maintenance updated successfully.",
      200
    );
  } catch (error) {
    console.error("Update maintenance error:", error);

    return apiError("Internal server error.", 500);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return PATCH(request, { params });
}
