import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { rupeesToPaise } from "@/app/lib/money";
import { validId } from "@/app/lib/hierarchy";
import MaintenanceConfiguration from "@/app/models/MaintenanceConfiguration";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import { writeAuditLog } from "@/app/lib/audit";

type Context = { params: Promise<{ id: string }> };

function parseAmount(body: Record<string, unknown>): number | null {
  try {
    if (typeof body.amountPaise === "number") return body.amountPaise;
    if (body.amount !== undefined) return rupeesToPaise(body.amount as string | number);
  } catch {
    return null;
  }
  return null;
}

async function validateScopeTarget(
  scope: string,
  scopeId: unknown,
  societyId: string,
): Promise<string | null> {
  if (scope === "society") return null;
  if (!validId(scopeId)) throw new Error("A valid scope id is required.");

  const exists =
    scope === "building"
      ? await Building.exists({ _id: scopeId, societyId })
      : scope === "wing"
        ? await Wing.exists({ _id: scopeId, societyId })
        : scope === "flat"
          ? await Flat.exists({ _id: scopeId, societyId })
          : null;

  if (!exists) throw new Error("The maintenance scope target was not found.");
  return String(scopeId);
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    if (!validId(id)) return apiError("Invalid maintenance configuration id.", 400);

    const gate = await requireSocietyAdmin(request);
    if (!gate.ok) return gate.response;

    const configuration = await MaintenanceConfiguration.findOne({
      _id: id,
      societyId: gate.context.societyId,
    });
    if (!configuration) return apiError("Maintenance configuration not found.", 404);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return apiError("Invalid request body.", 400);

    const update: Record<string, unknown> = {};
    if (typeof body.bhkType === "string" && body.bhkType.trim()) {
      update.bhkType = body.bhkType.trim();
    }
    if (body.calculationType !== undefined) {
      if (body.calculationType !== "fixed" && body.calculationType !== "per_sqft") {
        return apiError("Calculation type must be fixed or per_sqft.", 400);
      }
      update.calculationType = body.calculationType;
    }
    if (body.areaBasis !== undefined) {
      if (body.areaBasis !== "carpet" && body.areaBasis !== "builtup") {
        return apiError("Area basis must be carpet or builtup.", 400);
      }
      update.areaBasis = body.areaBasis;
    }
    if (body.amount !== undefined || body.amountPaise !== undefined) {
      const amountPaise = parseAmount(body);
      if (amountPaise === null || !Number.isSafeInteger(amountPaise) || amountPaise < 0) {
        return apiError("Enter a valid non-negative amount.", 400);
      }
      update.amountPaise = amountPaise;
    }
    if (body.parkingChargePerSlot !== undefined || body.parkingChargePerSlotPaise !== undefined) {
      let parkingChargePaise: number;
      try {
        parkingChargePaise =
          body.parkingChargePerSlotPaise !== undefined
            ? Number(body.parkingChargePerSlotPaise)
            : rupeesToPaise(body.parkingChargePerSlot as string | number);
      } catch {
        return apiError("Enter a valid parking charge per slot.", 400);
      }
      if (!Number.isSafeInteger(parkingChargePaise) || parkingChargePaise < 0) {
        return apiError("Parking charge per slot must be a valid non-negative amount.", 400);
      }
      update.parkingChargePerSlotPaise = parkingChargePaise;
    }
    if (body.rentalSurchargePercent !== undefined) {
      const rentalPercent = Number(body.rentalSurchargePercent);
      if (!Number.isFinite(rentalPercent) || rentalPercent < 0 || rentalPercent > 100) {
        return apiError("Rental surcharge must be between 0 and 100 percent.", 400);
      }
      update.rentalSurchargePercent = rentalPercent;
    }
    if (body.effectiveFrom !== undefined) {
      if (typeof body.effectiveFrom !== "string") return apiError("Effective date is invalid.", 400);
      const effectiveFrom = new Date(body.effectiveFrom);
      if (Number.isNaN(effectiveFrom.getTime())) return apiError("Effective date is invalid.", 400);
      update.effectiveFrom = effectiveFrom;
    }

    if (Object.keys(update).length === 0) return apiError("No fields to update.", 400);

    // The target is immutable for an existing configuration. This prevents a
    // society admin from moving a flat rule to another building/flat.
    if (body.scope !== undefined || body.scopeId !== undefined) {
      if (body.scope !== undefined && body.scope !== configuration.scope) {
        return apiError("Maintenance scope cannot be changed after creation.", 400);
      }
      if (body.scopeId !== undefined && String(body.scopeId ?? "") !== String(configuration.scopeId ?? "")) {
        return apiError("Maintenance scope target cannot be changed after creation.", 400);
      }
    }
    await validateScopeTarget(configuration.scope, configuration.scopeId, gate.context.societyId);

    const before = configuration.toObject();
    const updated = await MaintenanceConfiguration.findByIdAndUpdate(
      id,
      { $set: { ...update, configuredBy: gate.context.auth.userId } },
      { new: true, runValidators: true },
    ).lean();

    if (!updated) return apiError("Maintenance configuration not found.", 404);
    await writeAuditLog({
      societyId: gate.context.societyId,
      actorId: gate.context.auth.userId,
      action: "maintenance_configuration.updated",
      entityType: "MaintenanceConfiguration",
      entityId: id,
      before,
      after: update,
    });

    return apiSuccess({ configuration: updated }, "Maintenance configuration updated.", 200);
  } catch (error) {
    console.error("Update maintenance configuration error:", error);
    return apiError(error instanceof Error ? error.message : "Internal server error.", 400);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    if (!validId(id)) return apiError("Invalid maintenance configuration id.", 400);

    const gate = await requireSocietyAdmin(request);
    if (!gate.ok) return gate.response;

    const configuration = await MaintenanceConfiguration.findOne({
      _id: id,
      societyId: gate.context.societyId,
    }).lean();
    if (!configuration) return apiError("Maintenance configuration not found.", 404);

    await MaintenanceConfiguration.deleteOne({ _id: id, societyId: gate.context.societyId });
    await writeAuditLog({
      societyId: gate.context.societyId,
      actorId: gate.context.auth.userId,
      action: "maintenance_configuration.deleted",
      entityType: "MaintenanceConfiguration",
      entityId: id,
      before: configuration,
    });

    return apiSuccess({ deletedId: id }, "Maintenance configuration deleted.", 200);
  } catch (error) {
    console.error("Delete maintenance configuration error:", error);
    return apiError("Internal server error.", 500);
  }
}
