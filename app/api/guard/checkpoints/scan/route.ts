import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { coordinate, distanceMetres, getWatchmanContext, safeRecordedAt } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";
import PatrolCheckpoint from "@/app/models/PatrolCheckpoint";
import PatrolCheckpointLog from "@/app/models/PatrolCheckpointLog";

export async function POST(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.token !== "string" || !body.token.trim()) return apiError("Checkpoint QR token is required.", 400);
    const latitude = coordinate(body.latitude, -90, 90);
    const longitude = coordinate(body.longitude, -180, 180);
    if (latitude === null || longitude === null) return apiError("A valid scan location is required.", 400);
    const duty = await GuardDuty.findOne({ _id: body.dutyId, societyId: gate.context.societyId, watchmanId: gate.context.auth.userId, status: "active" }).select("_id").lean();
    if (!duty) return apiError("A checkpoint can only be scanned during active duty.", 409);
    const checkpoint = await PatrolCheckpoint.findOne({ societyId: gate.context.societyId, active: true, tokenHash: createHash("sha256").update(body.token.trim()).digest("hex") }).lean();
    if (!checkpoint) return apiError("This checkpoint QR is invalid or inactive.", 404);
    const existing = await PatrolCheckpointLog.findOne({ dutyId: duty._id, checkpointId: checkpoint._id }).lean();
    if (existing) return apiError("This checkpoint has already been recorded for the current duty.", 409);
    const distance = checkpoint.latitude != null && checkpoint.longitude != null ? distanceMetres(latitude, longitude, checkpoint.latitude, checkpoint.longitude) : null;
    if (distance !== null && checkpoint.allowedRadiusMetres != null && distance > checkpoint.allowedRadiusMetres) return apiError(`You are too far from this checkpoint (${Math.round(distance)}m away).`, 422);
    const log = await PatrolCheckpointLog.create({ societyId: gate.context.societyId, dutyId: duty._id, watchmanId: gate.context.auth.userId, checkpointId: checkpoint._id, latitude, longitude, accuracy: typeof body.accuracy === "number" ? Math.max(0, body.accuracy) : null, distanceMetres: distance, scannedAt: safeRecordedAt(body.scannedAt), accepted: true });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "patrol_checkpoint.scanned", entityType: "PatrolCheckpointLog", entityId: String(log._id), after: log.toObject() });
    return apiSuccess({ log, checkpoint: { _id: String(checkpoint._id), name: checkpoint.name } }, "Checkpoint recorded.", 201);
  } catch (error) {
    console.error("Checkpoint scan error:", error);
    if ((error as { code?: number })?.code === 11000) return apiError("This checkpoint has already been recorded for the current duty.", 409);
    return apiError("Internal server error.", 500);
  }
}
