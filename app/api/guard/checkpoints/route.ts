import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getWatchmanContext } from "@/app/lib/security";
import PatrolCheckpoint from "@/app/models/PatrolCheckpoint";
import PatrolCheckpointLog from "@/app/models/PatrolCheckpointLog";

export async function GET(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const checkpoints = await PatrolCheckpoint.find({ societyId: gate.context.societyId, active: true }).select("name description area expectedFrequencyMinutes latitude longitude allowedRadiusMetres").sort({ name: 1 }).lean();
    const duty = await (await import("@/app/models/GuardDuty")).default.findOne({ societyId: gate.context.societyId, watchmanId: gate.context.auth.userId, status: "active" }).select("_id").lean();
    const completed = duty ? await PatrolCheckpointLog.find({ dutyId: duty._id, accepted: true }).select("checkpointId scannedAt distanceMetres").lean() : [];
    return apiSuccess({ checkpoints, completed }, "Patrol checkpoints fetched.", 200);
  } catch (error) {
    console.error("Watchman checkpoints error:", error);
    return apiError("Internal server error.", 500);
  }
}
