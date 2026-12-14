import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { coordinate, getWatchmanContext, safeRecordedAt } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";

export async function POST(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const duty = await GuardDuty.findOne({ societyId: gate.context.societyId, watchmanId: gate.context.auth.userId, status: "active" });
    if (!duty) return apiError("No active duty was found.", 409);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const latitude = body?.latitude === undefined ? null : coordinate(body.latitude, -90, 90);
    const longitude = body?.longitude === undefined ? null : coordinate(body.longitude, -180, 180);
    if ((body?.latitude !== undefined && latitude === null) || (body?.longitude !== undefined && longitude === null)) return apiError("End coordinates are invalid.", 400);
    const endTime = safeRecordedAt(body?.endTime);
    if (endTime < new Date(duty.startTime ?? 0)) return apiError("End time cannot be before duty start.", 400);
    duty.status = "completed";
    duty.endTime = endTime;
    duty.completedAt = new Date();
    duty.endLocation = latitude !== null && longitude !== null ? { latitude, longitude, accuracy: typeof body?.accuracy === "number" ? body.accuracy : null, recordedAt: endTime } : null;
    await duty.save();
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "watchman.duty.ended", entityType: "GuardDuty", entityId: String(duty._id), after: duty.toObject() });
    return apiSuccess({ duty }, "Duty ended. Location tracking has stopped.", 200);
  } catch (error) {
    console.error("End duty error:", error);
    return apiError("Internal server error.", 500);
  }
}
