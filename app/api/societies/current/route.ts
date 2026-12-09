import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { connectDB } from "@/app/lib/mongodb";
import { canManageSociety, getSocietyContext } from "@/app/lib/society";
import Society from "@/app/models/Society";

/** Returns the signed-in user's active society and their role in it. */
export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;

    return apiSuccess(
      {
        society: {
          _id: context.society._id,
          name: context.society.name,
          slug: context.society.slug,
          inviteCode: context.society.inviteCode,
          address: context.society.address,
          monthlyMaintenance: context.society.monthlyMaintenance,
          role: context.membershipRole,
          flat: context.membership.flat,
        },
        canManage: canManageSociety(context.membershipRole),
      },
      "Active society fetched.",
      200
    );
  } catch (error) {
    console.error("Current society error:", error);

    return apiError("Internal server error.", 500);
  }
}

/** Updates editable details for the caller's active society. */
export async function PATCH(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;

    if (!canManageSociety(context.membershipRole)) {
      return apiError("Society admin access required.", 403);
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const input = body as Record<string, unknown>;
    const update: Record<string, string | number> = {};

    if (input.name !== undefined) {
      if (typeof input.name !== "string" || !input.name.trim()) {
        return apiError("Society name is required.", 400);
      }
      if (input.name.trim().length > 80) {
        return apiError("Society name must be at most 80 characters.", 400);
      }
      update.name = input.name.trim();
    }

    if (input.address !== undefined) {
      if (typeof input.address !== "string" || input.address.trim().length > 240) {
        return apiError("Address must be a text value up to 240 characters.", 400);
      }
      update.address = input.address.trim();
    }

    if (input.monthlyMaintenance !== undefined) {
      if (
        typeof input.monthlyMaintenance !== "number" ||
        !Number.isFinite(input.monthlyMaintenance) ||
        input.monthlyMaintenance < 0
      ) {
        return apiError("Monthly maintenance must be a non-negative number.", 400);
      }
      update.monthlyMaintenance = Math.round(input.monthlyMaintenance * 100) / 100;
    }

    if (Object.keys(update).length === 0) {
      return apiError("At least one society field is required.", 400);
    }

    await connectDB();
    const before = {
      name: context.society.name,
      address: context.society.address,
      monthlyMaintenance: context.society.monthlyMaintenance,
    };
    const society = await Society.findByIdAndUpdate(
      context.societyId,
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    if (!society) {
      return apiError("Society not found.", 404);
    }

    await writeAuditLog({
      societyId: context.societyId,
      actorId: context.auth.userId,
      action: "society.updated",
      entityType: "Society",
      entityId: context.societyId,
      before,
      after: {
        name: society.name,
        address: society.address ?? "",
        monthlyMaintenance: society.monthlyMaintenance ?? 0,
      },
      reason: "Society details updated by society administrator.",
    });

    return apiSuccess(
      {
        society: {
          _id: String(society._id),
          name: society.name,
          slug: society.slug,
          inviteCode: society.inviteCode,
          address: society.address ?? "",
          monthlyMaintenance: society.monthlyMaintenance ?? 0,
          role: context.membershipRole,
          flat: context.membership.flat,
        },
        canManage: true,
      },
      "Society details updated.",
      200
    );
  } catch (error) {
    console.error("Update current society error:", error);
    return apiError("Internal server error.", 500);
  }
}
