import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSecurityAdminContext, validId } from "@/app/lib/security";
import Membership from "@/app/models/Membership";
import WatchmanAssignment from "@/app/models/WatchmanAssignment";

type Context = { params: Promise<{ assignmentId: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;
    const { assignmentId } = await params;
    if (!validId(assignmentId)) return apiError("Invalid Watchman assignment id.", 400);

    const assignment = await WatchmanAssignment.findOne({ _id: assignmentId, societyId: gate.context.societyId });
    if (!assignment) return apiError("Watchman assignment not found.", 404);
    const before = assignment.toObject();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;

    if (typeof body?.active === "boolean") {
      assignment.active = body.active;
      assignment.deactivatedAt = body.active ? null : new Date();
      assignment.deactivatedBy = body.active ? null : gate.context.auth.userId as never;
      await Membership.updateOne(
        { societyId: gate.context.societyId, userId: assignment.userId },
        { $set: { role: body.active ? "watchman" : "resident" } }
      );
    }
    for (const field of ["employeeId", "phone", "shiftName", "shiftStart", "shiftEnd", "patrolArea"] as const) {
      if (typeof body?.[field] === "string") assignment[field] = body[field].trim();
    }
    await assignment.save();
    await writeAuditLog({
      societyId: gate.context.societyId,
      actorId: gate.context.auth.userId,
      action: assignment.active ? "watchman.updated" : "watchman.deactivated",
      entityType: "WatchmanAssignment",
      entityId: assignmentId,
      before,
      after: assignment.toObject(),
      reason: typeof body?.reason === "string" ? body.reason.trim() : "",
    });

    return apiSuccess({ assignment: assignment.toObject() }, "Watchman assignment updated.", 200);
  } catch (error) {
    console.error("Update Watchman error:", error);
    return apiError("Internal server error.", 500);
  }
}
