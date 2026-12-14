import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import RoleApplication from "@/app/models/RoleApplication";
import Membership from "@/app/models/Membership";
import User from "@/app/models/User";
import WatchmanAssignment from "@/app/models/WatchmanAssignment";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ applicationId: string }> }) {
  const gate = await requirePlatformAdmin(request);
  if (!gate.ok) return gate.response;
  const { applicationId } = await params;
  if (!isValidObjectId(applicationId)) return apiError("Invalid application id.", 400);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = body?.action === "approve" || body?.action === "reject" || body?.action === "revoke" ? body.action : null;
  if (!action) return apiError("Action must be approve, reject or revoke.", 400);
  const application = await RoleApplication.findById(applicationId);
  if (!application) return apiError("Application not found.", 404);
  if (String(application.applicantId) === gate.context.auth.userId) return apiError("You cannot review your own application.", 403);
  if (action !== "revoke" && !["pending", "under_review"].includes(application.status)) return apiError("This application has already been reviewed.", 409);
  const membership = await Membership.findOne({ userId: application.applicantId, societyId: application.societyId });
  if (!membership) return apiError("Applicant membership record not found.", 404);
  const nextStatus = action === "approve" ? "approved" : action === "reject" ? "rejected" : "revoked";
  const before = application.toObject();
  application.status = nextStatus as never;
  application.reviewedBy = gate.context.auth.userId as never;
  application.reviewedAt = new Date();
  application.reviewReason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 2000) : "Platform override";
  application.history.push({ status: nextStatus as never, actorId: gate.context.auth.userId as never, note: application.reviewReason, createdAt: new Date() } as never);
  if (action === "approve") {
    membership.role = application.requestedRole as never;
    membership.status = "active";
    await membership.save();
    if (application.requestedRole === "watchman") {
      const details = (application.details && typeof application.details === "object" ? application.details : {}) as Record<string, unknown>;
      await WatchmanAssignment.findOneAndUpdate(
        { societyId: application.societyId, userId: application.applicantId },
        { $set: { employeeId: typeof details.employeeId === "string" ? details.employeeId.trim() : "", phone: application.contact, shiftName: typeof details.shiftName === "string" ? details.shiftName.trim() : "", shiftStart: typeof details.shiftStart === "string" ? details.shiftStart.trim() : "", shiftEnd: typeof details.shiftEnd === "string" ? details.shiftEnd.trim() : "", patrolArea: typeof details.patrolArea === "string" ? details.patrolArea.trim() : "", active: true, assignedBy: gate.context.auth.userId, deactivatedAt: null, deactivatedBy: null } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    await User.findByIdAndUpdate(application.applicantId, { activeSocietyId: application.societyId });
  } else if (action === "revoke") {
    membership.role = "resident";
    await membership.save();
  }
  await application.save();
  const societyId = String(application.societyId);
  await writeAuditLog({ societyId, actorId: gate.context.auth.userId, action: `platform.role_application.${action}d`, entityType: "RoleApplication", entityId: applicationId, before, after: application.toObject(), reason: application.reviewReason });
  await notifyUserBestEffort({ userId: String(application.applicantId), societyId, type: `role_application.${nextStatus}`, title: `Society application ${nextStatus}`, message: `Your ${application.requestedRole.replace("_", " ")} application was ${nextStatus}.`, metadata: { applicationId, platformOverride: true }, idempotencyKey: `platform-role-review:${applicationId}:${nextStatus}` }).catch(() => undefined);
  return apiSuccess({ application }, `Application ${nextStatus}.`, 200);
}
