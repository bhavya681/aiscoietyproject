import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { requireSocietyPermission } from "@/app/lib/society";
import MaintenanceChargeHead from "@/app/models/MaintenanceChargeHead";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");
    if (!gate.ok) return gate.response;
    const { id } = await params;
    const head = await MaintenanceChargeHead.findOne({ _id: id, societyId: gate.context.societyId });
    if (!head) return apiError("Charge head not found.", 404);
    const before = head.toObject();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (typeof body?.active === "boolean") head.active = body.active;
    if (typeof body?.description === "string") head.description = body.description.trim();
    await head.save();
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "maintenance.charge_head.updated", entityType: "MaintenanceChargeHead", entityId: id, before, after: head.toObject() });
    return apiSuccess({ chargeHead: head }, "Charge head updated.", 200);
  } catch (error) {
    console.error("Update charge head error:", error);
    return apiError("Internal server error.", 500);
  }
}
