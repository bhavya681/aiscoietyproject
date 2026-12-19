import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin, getSocietyContext } from "@/app/lib/society";
import { rupeesToPaise } from "@/app/lib/money";
import { validId } from "@/app/lib/hierarchy";
import MaintenanceConfiguration, { MAINTENANCE_SCOPES } from "@/app/models/MaintenanceConfiguration";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(request: NextRequest) {
  const gate = await getSocietyContext(request); if (!gate.ok) return apiError(gate.message, gate.status);
  const configs = await MaintenanceConfiguration.find({ societyId: gate.context.societyId }).sort({ effectiveFrom: -1 }).lean();
  return apiSuccess({ configurations: configs }, "Maintenance configurations fetched.", 200);
}

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.scope !== "string" || !(MAINTENANCE_SCOPES as readonly string[]).includes(body.scope)) return apiError("A valid maintenance scope is required.", 400);
  if (typeof body.bhkType !== "string" || !body.bhkType.trim()) return apiError("BHK type is required.", 400);
  let amountPaise: number; try { amountPaise = typeof body.amountPaise === "number" ? body.amountPaise : rupeesToPaise(body.amount as string | number); } catch { return apiError("Enter a valid non-negative amount.", 400); }
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) return apiError("Amount must be a whole number of paise.", 400);
  const scope = body.scope as "society" | "building" | "wing" | "flat";
  const calculationType = body.calculationType === "per_sqft" ? "per_sqft" : "fixed";
  const areaBasis = body.areaBasis === "builtup" ? "builtup" : "carpet";
  let parkingChargePerSlotPaise = 0;
  try {
    parkingChargePerSlotPaise = body.parkingChargePerSlotPaise !== undefined
      ? Number(body.parkingChargePerSlotPaise)
      : body.parkingChargePerSlot !== undefined
        ? rupeesToPaise(body.parkingChargePerSlot as string | number)
        : 0;
  } catch {
    return apiError("Enter a valid parking charge per slot.", 400);
  }
  const rentalSurchargePercent = body.rentalSurchargePercent === undefined ? 0 : Number(body.rentalSurchargePercent);
  if (!Number.isSafeInteger(parkingChargePerSlotPaise) || parkingChargePerSlotPaise < 0) return apiError("Parking charge per slot must be a valid non-negative amount.", 400);
  if (!Number.isFinite(rentalSurchargePercent) || rentalSurchargePercent < 0 || rentalSurchargePercent > 100) return apiError("Rental surcharge must be between 0 and 100 percent.", 400);
  const scopeId = scope === "society" ? null : body.scopeId;
  if (scope !== "society" && !validId(scopeId)) return apiError("A valid scope id is required.", 400);
  if (scope === "building" && !(await Building.exists({ _id: scopeId, societyId: gate.context.societyId }))) return apiError("Building not found.", 404);
  if (scope === "wing" && !(await Wing.exists({ _id: scopeId, societyId: gate.context.societyId }))) return apiError("Wing not found.", 404);
  if (scope === "flat" && !(await Flat.exists({ _id: scopeId, societyId: gate.context.societyId }))) return apiError("Flat not found.", 404);
  const effectiveFrom = typeof body.effectiveFrom === "string" ? new Date(body.effectiveFrom) : new Date();
  if (Number.isNaN(effectiveFrom.getTime())) return apiError("Effective date is invalid.", 400);
  const config = await MaintenanceConfiguration.create({ societyId: gate.context.societyId, scope, scopeId, bhkType: body.bhkType.trim(), calculationType, areaBasis, parkingChargePerSlotPaise, rentalSurchargePercent, amountPaise, effectiveFrom, configuredBy: gate.context.auth.userId });
  await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "maintenance_configuration.created", entityType: "MaintenanceConfiguration", entityId: String(config._id), after: config.toObject() });
  return apiSuccess({ configuration: config }, "Maintenance configuration saved. Existing bills are unchanged.", 201);
}
