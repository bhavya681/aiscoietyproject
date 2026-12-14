import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSocietyContext, requireSocietyPermission } from "@/app/lib/society";
import MaintenanceChargeHead, { CHARGE_CALCULATION_TYPES } from "@/app/models/MaintenanceChargeHead";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    const heads = await MaintenanceChargeHead.find({ societyId: gate.context.societyId }).sort({ active: -1, effectiveFrom: -1, name: 1 }).lean();
    return apiSuccess({ chargeHeads: heads }, "Maintenance charge heads fetched.", 200);
  } catch (error) {
    console.error("Charge heads error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.name !== "string" || !body.name.trim()) return apiError("Charge head name is required.", 400);
    if (typeof body.calculationType !== "string" || !(CHARGE_CALCULATION_TYPES as readonly string[]).includes(body.calculationType)) return apiError("Invalid calculation type.", 400);
    const amountPaise = Number(body.amountPaise ?? 0);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) return apiError("amountPaise must be a non-negative integer.", 400);
    const effectiveFrom = new Date(typeof body.effectiveFrom === "string" ? body.effectiveFrom : "");
    if (Number.isNaN(effectiveFrom.getTime())) return apiError("A valid effective date is required.", 400);
    const head = await MaintenanceChargeHead.create({ societyId: gate.context.societyId, name: body.name.trim(), description: typeof body.description === "string" ? body.description.trim() : "", calculationType: body.calculationType, amountPaise, rateBasisPoints: body.rateBasisPoints == null ? null : Number(body.rateBasisPoints), applicability: body.applicability && typeof body.applicability === "object" ? body.applicability : {}, effectiveFrom, billingFrequency: typeof body.billingFrequency === "string" ? body.billingFrequency : "monthly", approvalStatus: "pending", createdBy: gate.context.auth.userId });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "maintenance.charge_head.created", entityType: "MaintenanceChargeHead", entityId: String(head._id), after: head.toObject() });
    return apiSuccess({ chargeHead: head }, "Charge head submitted for approval.", 201);
  } catch (error) {
    console.error("Create charge head error:", error);
    return apiError("Internal server error.", 500);
  }
}
