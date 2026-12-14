import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { coordinate, getWatchmanContext, safeRecordedAt } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";

export async function POST(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const existing = await GuardDuty.findOne({ societyId: gate.context.societyId, watchmanId: gate.context.auth.userId, status: "active" }).lean();
    if (existing) return apiError("You already have an active duty.", 409);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const latitude = body?.latitude === undefined ? null : coordinate(body.latitude, -90, 90);
    const longitude = body?.longitude === undefined ? null : coordinate(body.longitude, -180, 180);
    if ((body?.latitude !== undefined && latitude === null) || (body?.longitude !== undefined && longitude === null)) return apiError("Start coordinates are invalid.", 400);
    const startTime = safeRecordedAt(body?.startTime);
    try {
      const duty = await GuardDuty.create({
        watchmanId: gate.context.auth.userId,
        assignmentId: gate.context.assignment._id,
        societyId: gate.context.societyId,
        shiftName: gate.context.assignment.shiftName,
        startTime,
        startLocation: latitude !== null && longitude !== null ? { latitude, longitude, accuracy: typeof body?.accuracy === "number" ? body.accuracy : null, recordedAt: startTime } : null,
        status: "active",
        createdBy: gate.context.auth.userId,
      });
      await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "watchman.duty.started", entityType: "GuardDuty", entityId: String(duty._id), after: duty.toObject() });
      return apiSuccess({ duty }, "Duty started. Location tracking is now active.", 201);
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) return apiError("You already have an active duty.", 409);
      throw error;
    }
  } catch (error) {
    console.error("Start duty error:", error);
    return apiError("Internal server error.", 500);
  }
}
