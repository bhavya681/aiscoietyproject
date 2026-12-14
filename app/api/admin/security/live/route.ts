import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSecurityAdminContext } from "@/app/lib/security";
import GuardDuty from "@/app/models/GuardDuty";
import GuardLocation from "@/app/models/GuardLocation";
import WatchmanAssignment from "@/app/models/WatchmanAssignment";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;

    const assignments = await WatchmanAssignment.find({ societyId: gate.context.societyId, active: true })
      .populate("userId", "name email phone")
      .lean();
    const dutyIds = await GuardDuty.find({ societyId: gate.context.societyId, status: "active" }).distinct("_id");
    const duties = await GuardDuty.find({ _id: { $in: dutyIds } }).lean();
    const latest = await Promise.all(
      duties.map(async (duty) => GuardLocation.findOne({ dutyId: duty._id }).sort({ recordedAt: -1 }).lean())
    );
    const dutyMap = new Map(duties.map((duty) => [String(duty.watchmanId), duty]));
    const locationMap = new Map(latest.filter(Boolean).map((location) => [String(location!.watchmanId), location]));

    const watchmen = assignments.map((assignment) => {
      const user = assignment.userId as unknown as Record<string, unknown> | null;
      const duty = dutyMap.get(String(user?._id ?? assignment.userId));
      const location = locationMap.get(String(user?._id ?? assignment.userId));
      const stale = !location || Date.now() - new Date(location.recordedAt).getTime() > 2 * 60 * 1000;
      return {
        assignmentId: String(assignment._id),
        userId: String(user?._id ?? assignment.userId),
        name: String(user?.name ?? "Watchman"),
        employeeId: assignment.employeeId,
        shiftName: assignment.shiftName,
        patrolArea: assignment.patrolArea,
        dutyId: duty ? String(duty._id) : null,
        dutyStatus: duty?.status ?? "off_duty",
        trackingStatus: !duty ? "duty_ended" : stale ? "stale" : "updating",
        location: location
          ? {
              latitude: location.latitude,
              longitude: location.longitude,
              accuracy: location.accuracy,
              recordedAt: location.recordedAt,
            }
          : null,
      };
    });

    return apiSuccess({ watchmen, refreshedAt: new Date().toISOString() }, "Live Watchman status fetched.", 200);
  } catch (error) {
    console.error("Live Watchman status error:", error);
    return apiError("Internal server error.", 500);
  }
}
