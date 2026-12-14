import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyPermission, canApproveSocietyRole } from "@/app/lib/society";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import RoleApplication from "@/app/models/RoleApplication";
import Membership from "@/app/models/Membership";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Flat from "@/app/models/Flat";
import User from "@/app/models/User";
import WatchmanAssignment from "@/app/models/WatchmanAssignment";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ applicationId: string }> }) {
  const gate = await requireSocietyPermission(request, "manage_role_applications");
  if (!gate.ok) return gate.response;
  const { applicationId } = await params;
  if (!isValidObjectId(applicationId)) return apiError("Invalid application id.", 400);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = body?.action === "approve" || body?.action === "reject" || body?.action === "cancel" || body?.action === "revoke" ? body.action : null;
  if (!action) return apiError("Action must be approve, reject, cancel or revoke.", 400);
  const application = await RoleApplication.findOne({ _id: applicationId, societyId: gate.context.societyId });
  if (!application) return apiError("Application not found.", 404);
  if (String(application.applicantId) === gate.context.auth.userId) return apiError("You cannot review your own application.", 403);
  if (action === "approve" && !canApproveSocietyRole(gate.context.membershipRole, application.requestedRole as never)) return apiError("You are not authorized to approve this role.", 403);
  if (action === "approve" && application.requestedRole === "resident" && !application.flatId) return apiError("A resident application must include an approved flat assignment.", 400);
  if (action === "revoke" && !["owner", "admin"].includes(gate.context.membershipRole)) return apiError("Only a society owner or admin can revoke a role.", 403);
  const nextStatus = action === "approve" ? "approved" : action === "reject" ? "rejected" : action === "cancel" ? "cancelled" : "revoked";
  if (action !== "revoke" && !["pending", "under_review"].includes(application.status)) return apiError("This application has already been reviewed.", 409);
  const note = typeof body?.reason === "string" ? body.reason.trim().slice(0, 2000) : "";
  const membership = await Membership.findOne({ userId: application.applicantId, societyId: gate.context.societyId });
  if (!membership) return apiError("Applicant membership record not found.", 404);
  const before = application.toObject();
  application.status = nextStatus as never;
  application.reviewedBy = gate.context.auth.userId as never;
  application.reviewedAt = new Date();
  application.reviewReason = note;
  application.history.push({ status: nextStatus as never, actorId: gate.context.auth.userId as never, note, createdAt: new Date() } as never);
  if (action === "approve") {
    if (application.requestedRole !== "resident") {
      const conflict = await Membership.findOne({ societyId: gate.context.societyId, role: application.requestedRole, status: "active", userId: { $ne: application.applicantId } }).lean();
      if (conflict && ["chairman", "secretary", "treasurer", "accountant", "internal_auditor", "external_auditor", "watchman"].includes(application.requestedRole)) return apiError("This role is already assigned. Revoke or reassign it first.", 409);
    }
    membership.role = application.requestedRole as never;
    membership.status = "active";
    await membership.save();
    if (application.requestedRole === "watchman") {
      const details = (application.details && typeof application.details === "object" ? application.details : {}) as Record<string, unknown>;
      await WatchmanAssignment.findOneAndUpdate(
        { societyId: gate.context.societyId, userId: application.applicantId },
        { $set: { employeeId: typeof details.employeeId === "string" ? details.employeeId.trim() : "", phone: application.contact, shiftName: typeof details.shiftName === "string" ? details.shiftName.trim() : "", shiftStart: typeof details.shiftStart === "string" ? details.shiftStart.trim() : "", shiftEnd: typeof details.shiftEnd === "string" ? details.shiftEnd.trim() : "", patrolArea: typeof details.patrolArea === "string" ? details.patrolArea.trim() : "", active: true, assignedBy: gate.context.auth.userId, deactivatedAt: null, deactivatedBy: null } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    if (application.requestedRole === "resident" && application.flatId) {
      await FlatMemberAssociation.updateOne({ flatId: application.flatId, userId: application.applicantId, societyId: gate.context.societyId, status: "pending" }, { $set: { status: "approved", reviewedBy: gate.context.auth.userId, reviewedAt: new Date() } });
      const flat = await Flat.findOne({ _id: application.flatId, societyId: gate.context.societyId }).lean();
      if (flat) {
        membership.flat = String(flat.number ?? "");
        await membership.save();
        await Flat.updateOne({ _id: flat._id }, { $set: { status: "occupied" } });
      }
    }
    await User.findByIdAndUpdate(application.applicantId, { activeSocietyId: gate.context.societyId });
  } else if (action === "revoke") {
    membership.role = "resident";
    await membership.save();
  }
  await application.save();
  await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: `role_application.${action}d`, entityType: "RoleApplication", entityId: applicationId, before, after: application.toObject(), reason: note });
  await notifyUserBestEffort({ userId: String(application.applicantId), societyId: gate.context.societyId, type: `role_application.${nextStatus}`, title: `Society application ${nextStatus}`, message: action === "approve" ? `Your ${application.requestedRole.replace("_", " ")} role is now active.` : `Your ${application.requestedRole.replace("_", " ")} application was ${nextStatus}${note ? `: ${note}` : "."}`, metadata: { applicationId, link: "/role-applications" }, idempotencyKey: `role-application-review:${applicationId}:${nextStatus}` }).catch(() => undefined);
  return apiSuccess({ application }, `Application ${nextStatus}.`, 200);
}
