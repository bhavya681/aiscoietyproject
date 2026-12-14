import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getWatchmanContext } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";
import GuardLocation from "@/app/models/GuardLocation";
import PatrolCheckpointLog from "@/app/models/PatrolCheckpointLog";

export async function GET(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") ?? 20) || 20, 1), 60);
    const duties = await GuardDuty.find({ societyId: gate.context.societyId, watchmanId: gate.context.auth.userId }).sort({ startTime: -1 }).limit(limit).lean();
    const dutyIds = duties.map((duty) => duty._id);
    const [locations, checkpoints] = await Promise.all([
      GuardLocation.find({ dutyId: { $in: dutyIds } }).sort({ recordedAt: 1 }).limit(limit * 300).lean(),
      PatrolCheckpointLog.find({ dutyId: { $in: dutyIds } }).populate("checkpointId", "name").sort({ scannedAt: 1 }).lean(),
    ]);
    return apiSuccess({ duties, locations, checkpoints }, "Your Watchman history fetched.", 200);
  } catch (error) {
    console.error("Watchman history error:", error);
    return apiError("Internal server error.", 500);
  }
}
