import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getWatchmanContext } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";

export async function GET(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const duty = await GuardDuty.findOne({ societyId: gate.context.societyId, watchmanId: gate.context.auth.userId, status: "active" }).sort({ startTime: -1 }).lean();
    return apiSuccess({ duty }, "Current duty fetched.", 200);
  } catch (error) {
    console.error("Current duty error:", error);
    return apiError("Internal server error.", 500);
  }
}
