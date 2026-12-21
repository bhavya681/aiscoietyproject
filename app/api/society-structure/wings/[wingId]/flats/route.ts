import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import { validId } from "@/app/lib/hierarchy";
import { writeAuditLog } from "@/app/lib/audit";
import { rupeesToPaise } from "@/app/lib/money";
import MaintenanceConfiguration from "@/app/models/MaintenanceConfiguration";

type Ctx = { params: Promise<{ wingId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { wingId } = await params; if (!validId(wingId)) return apiError("Invalid wing id.", 400);
  const wing = await Wing.findOne({ _id: wingId, societyId: gate.context.societyId }); if (!wing) return apiError("Wing not found.", 404);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const input = Array.isArray(body?.flats) ? body.flats : [body];
  if (!input.length || input.some((item) => !item || typeof item.number !== "string" || !item.number.trim() || typeof item.bhkType !== "string" || !item.bhkType.trim())) return apiError("Each flat needs a number and BHK type.", 400);
  const occupancyStatuses = ["owner_occupied", "rented", "vacant", "unknown"];
  const parkingTypes = ["open", "covered", "stilt", "basement", "secured", "other"];
  const maintenance = body?.maintenance && typeof body.maintenance === "object" ? body.maintenance as Record<string, unknown> : null;
  let maintenanceTemplate: { amountPaise: number; calculationType: "fixed" | "per_sqft"; areaBasis: "carpet" | "builtup"; parkingChargePerSlotPaise: number; rentalSurchargePercent: number } | null = null;
  if (maintenance && maintenance.enabled !== false) {
    try {
      const amountPaise = rupeesToPaise(maintenance.amount as string | number);
      const parkingChargePerSlotPaise = maintenance.parkingChargePerSlot === undefined ? 0 : rupeesToPaise(maintenance.parkingChargePerSlot as string | number);
      const rentalSurchargePercent = maintenance.rentalSurchargePercent === undefined ? 0 : Number(maintenance.rentalSurchargePercent);
      if (amountPaise < 0 || parkingChargePerSlotPaise < 0 || !Number.isFinite(rentalSurchargePercent) || rentalSurchargePercent < 0 || rentalSurchargePercent > 100) return apiError("Enter valid maintenance amount, parking charge and rental surcharge.", 400);
      maintenanceTemplate = {
        amountPaise,
        calculationType: maintenance.calculationType === "per_sqft" ? "per_sqft" : "fixed",
        areaBasis: maintenance.areaBasis === "builtup" ? "builtup" : "carpet",
        parkingChargePerSlotPaise,
        rentalSurchargePercent,
      };
    } catch {
      return apiError("Enter a valid maintenance amount or rate.", 400);
    }
  }
  const documents = input.map((item) => ({
    societyId: gate.context.societyId,
    buildingId: String(wing.buildingId),
    wingId,
    number: String(item.number).trim(),
    bhkType: String(item.bhkType).trim(),
    carpetArea: typeof item.carpetArea === "number" && item.carpetArea >= 0 ? item.carpetArea : null,
    builtupArea: typeof item.builtupArea === "number" && item.builtupArea >= 0 ? item.builtupArea : null,
    occupancyStatus: occupancyStatuses.includes(item.occupancyStatus) ? item.occupancyStatus : "unknown",
    parkingAvailable: Boolean(item.parkingAvailable ?? false),
    parkingSlots: Number.isInteger(item.parkingSlots) && item.parkingSlots >= 0 ? item.parkingSlots : 0,
    parkingType: parkingTypes.includes(item.parkingType) ? item.parkingType : null,
    parkingNumber: typeof item.parkingNumber === "string" && item.parkingNumber.trim() ? item.parkingNumber.trim() : null,
    status: "vacant",
  }));
  try {
    const flats = await Flat.insertMany(documents, { ordered: true });
    for (const flat of flats) {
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
      await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "flat.created", entityType: "Flat", entityId: String(flat._id), after: flat.toObject() });
    }
    return apiSuccess({ flats, maintenanceConfigured: Boolean(maintenanceTemplate) }, "Flat(s) created.", 201);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return apiError("A flat number already exists in this wing.", 409);
    return apiError("Internal server error.", 500);
  }
}
