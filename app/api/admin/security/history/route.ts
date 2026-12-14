import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSecurityAdminContext, validId } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";
import GuardLocation from "@/app/models/GuardLocation";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;
    const params = request.nextUrl.searchParams;
    const watchmanId = params.get("watchmanId");
    const date = params.get("date");
    const limit = Math.min(Math.max(Number(params.get("limit") ?? 25) || 25, 1), 100);
    const filter: Record<string, unknown> = { societyId: gate.context.societyId };
    if (watchmanId) {
      if (!validId(watchmanId)) return apiError("Invalid Watchman id.", 400);
      filter.watchmanId = watchmanId;
    }
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const start = new Date(`${date}T00:00:00.000Z`);
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      filter.startTime = { $gte: start, $lt: end };
    }
    const duties = await GuardDuty.find(filter).sort({ startTime: -1 }).limit(limit).populate("watchmanId", "name email").lean();
    const locations = await GuardLocation.find({ societyId: gate.context.societyId, dutyId: { $in: duties.map((duty) => duty._id) } }).sort({ recordedAt: 1 }).limit(limit * 300).lean();
    const locationsByDuty = new Map<string, typeof locations>();
    for (const location of locations) {
      const key = String(location.dutyId);
      const rows = locationsByDuty.get(key) ?? [];
      rows.push(location);
      locationsByDuty.set(key, rows);
    }
    return apiSuccess({
      duties: duties.map((duty) => ({ ...duty, _id: String(duty._id), watchmanId: typeof duty.watchmanId === "object" && duty.watchmanId ? { ...duty.watchmanId, _id: String((duty.watchmanId as { _id: unknown })._id) } : String(duty.watchmanId), locations: locationsByDuty.get(String(duty._id)) ?? [] })),
    }, "Watchman duty history fetched.", 200);
  } catch (error) {
    console.error("Watchman history error:", error);
    return apiError("Internal server error.", 500);
  }
}
