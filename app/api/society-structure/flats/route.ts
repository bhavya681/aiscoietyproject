import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { getWingInSociety } from "@/app/lib/hierarchy";
import Flat from "@/app/models/Flat";
import { writeAuditLog } from "@/app/lib/audit";
import { rupeesToPaise } from "@/app/lib/money";
import MaintenanceConfiguration from "@/app/models/MaintenanceConfiguration";

const OCCUPANCY_STATUSES = ["owner_occupied", "rented", "vacant", "unknown"];
const PARKING_TYPES = ["open", "covered", "stilt", "basement", "secured", "other"];

function optionalArea(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return apiError("Request body is required.", 400);

  const buildingId = typeof body.buildingId === "string" ? body.buildingId : "";
  const wingId = typeof body.wingId === "string" ? body.wingId : "";
  const number = typeof body.number === "string" ? body.number.trim() : "";
  const bhkType = typeof body.bhkType === "string" ? body.bhkType.trim() : "";

  if (!buildingId || !wingId) return apiError("buildingId and wingId are required.", 400);
  if (!number) return apiError("Flat number is required.", 400);
  if (!bhkType) return apiError("BHK type is required.", 400);

  const wing = await getWingInSociety(wingId, gate.context.societyId);
  if (!wing || String(wing.buildingId) !== buildingId) {
    return apiError("Wing not found in this society.", 404);
  }

  const occupancyStatus =
    typeof body.occupancyStatus === "string" && OCCUPANCY_STATUSES.includes(body.occupancyStatus)
      ? body.occupancyStatus
      : "unknown";
  const parkingType =
    typeof body.parkingType === "string" && PARKING_TYPES.includes(body.parkingType)
      ? body.parkingType
      : null;
  const maintenance = body.maintenance && typeof body.maintenance === "object" ? body.maintenance as Record<string, unknown> : null;
  let maintenanceTemplate: Record<string, unknown> | null = null;
  if (maintenance && maintenance.enabled !== false) {
    try {
      const amountPaise = rupeesToPaise(maintenance.amount as string | number);
      const parkingChargePerSlotPaise = maintenance.parkingChargePerSlot === undefined ? 0 : rupeesToPaise(maintenance.parkingChargePerSlot as string | number);
      const rentalSurchargePercent = maintenance.rentalSurchargePercent === undefined ? 0 : Number(maintenance.rentalSurchargePercent);
      if (amountPaise < 0 || parkingChargePerSlotPaise < 0 || !Number.isFinite(rentalSurchargePercent) || rentalSurchargePercent < 0 || rentalSurchargePercent > 100) return apiError("Enter valid maintenance amount, parking charge and rental surcharge.", 400);
      maintenanceTemplate = {
        calculationType: maintenance.calculationType === "per_sqft" ? "per_sqft" : "fixed",
        areaBasis: maintenance.areaBasis === "builtup" ? "builtup" : "carpet",
        amountPaise,
        parkingChargePerSlotPaise,
        rentalSurchargePercent,
      };
    } catch {
      return apiError("Enter a valid maintenance amount or rate.", 400);
    }
  }

  try {
    const flat = await Flat.create({
      societyId: gate.context.societyId,
      buildingId,
      wingId,
      number,
      bhkType,
      carpetArea: optionalArea(body.carpetArea),
      builtupArea: optionalArea(body.builtupArea),
      occupancyStatus,
      parkingAvailable: Boolean(body.parkingAvailable ?? false),
      parkingSlots:
        Number.isInteger(body.parkingSlots) && (body.parkingSlots as number) >= 0
          ? (body.parkingSlots as number)
          : 0,
      parkingType,
      parkingNumber: typeof body.parkingNumber === "string" && body.parkingNumber.trim() ? body.parkingNumber.trim() : null,
      status: typeof body.status === "string" ? body.status : "vacant",
    });

    if (maintenanceTemplate) {
      await MaintenanceConfiguration.create({
        societyId: gate.context.societyId,
        scope: "flat",
        scopeId: flat._id,
        bhkType: flat.bhkType,
        ...maintenanceTemplate,
        effectiveFrom: new Date(),
        configuredBy: gate.context.auth.userId,
      });
    }

    await writeAuditLog({
      societyId: gate.context.societyId,
      actorId: gate.context.auth.userId,
      action: "flat.created",
      entityType: "Flat",
      entityId: String(flat._id),
      after: flat.toObject(),
    });

    return apiSuccess({ flat: flat.toObject() }, "Flat created.", 201);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return apiError("A flat with that number already exists in this wing.", 409);
    }
    console.error("Create flat error:", error);
    return apiError("Internal server error.", 500);
  }
}
