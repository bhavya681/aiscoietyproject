import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { requireSocietyAdmin } from "@/app/lib/society";
import { billingPeriodFromDate } from "@/app/lib/billingRules";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";

/**
 * Raises a maintenance charge for a member of the active society.
 *
 * The target resident must already be a member of that society; an admin cannot
 * bill somebody who belongs to a different society.
 */
export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { userId, memberIds, amount, dueDate } = body as Record<string, unknown>;

    const resolvedUserIds: string[] = [];

    if (Array.isArray(memberIds) && memberIds.length > 0) {
      for (const id of memberIds) {
        if (typeof id === "string" && isValidObjectId(id)) {
          resolvedUserIds.push(id);
        }
      }

      if (resolvedUserIds.length === 0) {
        return apiError("At least one valid member id is required.", 400);
      }
    } else {
      if (typeof userId !== "string" || !userId || !isValidObjectId(userId)) {
        return apiError("A valid resident id is required.", 400);
      }

      resolvedUserIds.push(userId);
    }

    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return apiError("Amount must be a number greater than zero.", 400);
    }

    if (typeof dueDate !== "string" || Number.isNaN(Date.parse(dueDate))) {
      return apiError("A valid dueDate is required.", 400);
    }

    const normalizedDueDate = new Date(dueDate);

    const billingPeriod = billingPeriodFromDate(normalizedDueDate);
    const locked = await isPeriodLocked(context.societyId, billingPeriod);
    if (locked) {
      return apiError("This financial period is locked. Cannot create maintenance records for locked periods. Contact platform administrator.", 409);
    }

    const memberships = await Membership.find({
      userId: { $in: resolvedUserIds },
      societyId: context.societyId,
    }).select("_id userId").lean();

    const foundUserIds = new Set(memberships.map((m) => String(m.userId)));

    for (const id of resolvedUserIds) {
      if (!foundUserIds.has(id)) {
        return apiError(`Member ${id} is not part of this society.`, 404);
      }
    }

    const created: unknown[] = [];

    for (const membership of memberships) {
      const existing = await Maintenance.findOne({
        userId: membership.userId,
        societyId: context.societyId,
        dueDate: normalizedDueDate,
      }).lean();

      if (existing) {
        continue;
      }

      const row = await Maintenance.create({
        userId: membership.userId,
        societyId: context.societyId,
        monthlyAmount: amount,
        pendingAmount: amount,
        dueDate: normalizedDueDate,
        status: "pending",
      });

      created.push(row);
    }

    return apiSuccess(
      { maintenance: created, count: created.length },
      `Maintenance record${created.length === 1 ? "" : "s"} created successfully.`,
      201
    );
  } catch (error) {
    console.error("Create maintenance error:", error);

    return apiError("Internal server error.", 500);
  }
}

/** All maintenance for the active society (admins only). */
export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;

    const maintenance = await Maintenance.find({
      societyId: context.societyId,
      billId: null,
    })
      .populate("userId", "name email")
      .sort({ dueDate: -1 })
      .lean();

    return apiSuccess({ maintenance }, "All maintenance fetched.", 200);
  } catch (error) {
    console.error("Get all maintenance error:", error);

    return apiError("Internal server error.", 500);
  }
}