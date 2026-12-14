import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { coordinate, getWatchmanContext, safeRecordedAt } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";
import GuardLocation from "@/app/models/GuardLocation";

export async function POST(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.idempotencyKey !== "string" || body.idempotencyKey.trim().length < 8) return apiError("A unique location idempotency key is required.", 400);
    const latitude = coordinate(body.latitude, -90, 90);
    const longitude = coordinate(body.longitude, -180, 180);
    if (latitude === null || longitude === null) return apiError("A valid latitude and longitude are required.", 400);
    const duty = await GuardDuty.findOne({ _id: body.dutyId, societyId: gate.context.societyId, watchmanId: gate.context.auth.userId, status: "active" }).select("_id").lean();
    if (!duty) return apiError("Location can only be submitted during your active duty.", 409);
    const recordedAt = safeRecordedAt(body.recordedAt);
    if (recordedAt.getTime() > Date.now() + 5 * 60 * 1000) return apiError("Location timestamp cannot be in the future.", 400);
    const location = await GuardLocation.findOneAndUpdate(
      { dutyId: duty._id, idempotencyKey: body.idempotencyKey.trim() },
      { $setOnInsert: { watchmanId: gate.context.auth.userId, societyId: gate.context.societyId, dutyId: duty._id, latitude, longitude, accuracy: typeof body.accuracy === "number" ? Math.max(0, body.accuracy) : null, altitude: typeof body.altitude === "number" ? body.altitude : null, speed: typeof body.speed === "number" ? Math.max(0, body.speed) : null, heading: typeof body.heading === "number" ? Math.min(Math.max(body.heading, 0), 360) : null, recordedAt, receivedAt: new Date(), source: body.source === "web" ? "web" : "mobile", idempotencyKey: body.idempotencyKey.trim() } },
      { upsert: true, new: true }
    ).lean();
    return apiSuccess({ location }, "Location synchronized.", 201);
  } catch (error) {
    console.error("Guard location error:", error);
    if ((error as { code?: number })?.code === 11000) return apiSuccess({}, "Location was already synchronized.", 200);
    return apiError("Internal server error.", 500);
  }
}
