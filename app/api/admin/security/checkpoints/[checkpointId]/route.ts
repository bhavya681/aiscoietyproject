import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSecurityAdminContext, validId } from "@/app/lib/security";
import PatrolCheckpoint from "@/app/models/PatrolCheckpoint";

type Context = { params: Promise<{ checkpointId: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;
    const { checkpointId } = await params;
    if (!validId(checkpointId)) return apiError("Invalid checkpoint id.", 400);
    const checkpoint = await PatrolCheckpoint.findOne({ _id: checkpointId, societyId: gate.context.societyId });
    if (!checkpoint) return apiError("Checkpoint not found.", 404);
    const before = checkpoint.toObject();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (typeof body?.active === "boolean") checkpoint.active = body.active;
    for (const field of ["name", "description", "area"] as const) if (typeof body?.[field] === "string") checkpoint[field] = body[field].trim();
    if (body?.expectedFrequencyMinutes !== undefined) checkpoint.expectedFrequencyMinutes = Math.min(Math.max(Number(body.expectedFrequencyMinutes) || 120, 1), 1440);
    if (body?.allowedRadiusMetres !== undefined) checkpoint.allowedRadiusMetres = body.allowedRadiusMetres == null ? null : Math.max(0, Number(body.allowedRadiusMetres) || 0);
    await checkpoint.save();
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "patrol_checkpoint.updated", entityType: "PatrolCheckpoint", entityId: checkpointId, before, after: checkpoint.toObject() });
    return apiSuccess({ checkpoint: checkpoint.toObject() }, "Patrol checkpoint updated.", 200);
  } catch (error) {
    console.error("Update checkpoint error:", error);
    return apiError("Internal server error.", 500);
  }
}
