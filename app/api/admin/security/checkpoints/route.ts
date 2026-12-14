import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSecurityAdminContext, coordinate, validId } from "@/app/lib/security";
import Building from "@/app/models/Building";
import PatrolCheckpoint from "@/app/models/PatrolCheckpoint";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;
    const checkpoints = await PatrolCheckpoint.find({ societyId: gate.context.societyId }).sort({ active: -1, name: 1 }).lean();
    return apiSuccess({ checkpoints: checkpoints.map((checkpoint) => ({ _id: String(checkpoint._id), societyId: String(checkpoint.societyId), name: checkpoint.name, description: checkpoint.description, buildingId: checkpoint.buildingId ? String(checkpoint.buildingId) : null, area: checkpoint.area, latitude: checkpoint.latitude, longitude: checkpoint.longitude, allowedRadiusMetres: checkpoint.allowedRadiusMetres, expectedFrequencyMinutes: checkpoint.expectedFrequencyMinutes, active: checkpoint.active, createdAt: checkpoint.createdAt })) }, "Patrol checkpoints fetched.", 200);
  } catch (error) {
    console.error("List checkpoints error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.name !== "string" || !body.name.trim()) return apiError("Checkpoint name is required.", 400);
    if (body.buildingId !== undefined && body.buildingId !== null && !validId(body.buildingId)) return apiError("Invalid building id.", 400);
    if (body.buildingId && !(await Building.exists({ _id: body.buildingId, societyId: gate.context.societyId }))) return apiError("Building not found.", 404);
    const latitude = body.latitude === undefined || body.latitude === null ? null : coordinate(body.latitude, -90, 90);
    const longitude = body.longitude === undefined || body.longitude === null ? null : coordinate(body.longitude, -180, 180);
    if ((body.latitude !== undefined && latitude === null) || (body.longitude !== undefined && longitude === null)) return apiError("Checkpoint coordinates are invalid.", 400);
    const token = randomBytes(32).toString("base64url");
    const checkpoint = await PatrolCheckpoint.create({
      societyId: gate.context.societyId,
      name: body.name.trim(),
      description: typeof body.description === "string" ? body.description.trim() : "",
      buildingId: body.buildingId ?? null,
      area: typeof body.area === "string" ? body.area.trim() : "",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      latitude,
      longitude,
      allowedRadiusMetres: body.allowedRadiusMetres == null ? null : Math.max(0, Number(body.allowedRadiusMetres) || 0),
      expectedFrequencyMinutes: Math.min(Math.max(Number(body.expectedFrequencyMinutes) || 120, 1), 1440),
      createdBy: gate.context.auth.userId,
    });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "patrol_checkpoint.created", entityType: "PatrolCheckpoint", entityId: String(checkpoint._id), after: checkpoint.toObject() });
    return apiSuccess({ checkpoint: { ...checkpoint.toObject(), _id: String(checkpoint._id), token } }, "Patrol checkpoint created. Save this QR token securely.", 201);
  } catch (error) {
    console.error("Create checkpoint error:", error);
    return apiError("Internal server error.", 500);
  }
}
