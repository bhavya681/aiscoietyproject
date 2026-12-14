import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSecurityAdminContext, getWatchmanContext, validId } from "@/app/lib/security";
import { getSocietyContext } from "@/app/lib/society";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import VisitorRequest from "@/app/models/VisitorRequest";

type Context = { params: Promise<{ requestId: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const { requestId } = await params;
    if (!validId(requestId)) return apiError("Invalid visitor request id.", 400);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = typeof body?.action === "string" ? body.action : "";
    const admin = await getSecurityAdminContext(request);
    const watchman = admin.ok ? null : await getWatchmanContext(request);
    const resident = admin.ok || watchman?.ok ? null : await getSocietyContext(request);
    const societyId = admin.ok ? admin.context.societyId : watchman?.ok ? watchman.context.societyId : resident && resident.ok ? resident.context.societyId : null;
    if (!societyId) return resident && !resident.ok ? apiError(resident.message, resident.status) : apiError("Access denied.", 403);
    const requestRow = await VisitorRequest.findOne({ _id: requestId, societyId });
    if (!requestRow) return apiError("Visitor request not found.", 404);
    const before = requestRow.toObject();
    const actorId = admin.ok ? admin.context.auth.userId : watchman?.ok ? watchman.context.auth.userId : resident && resident.ok ? resident.context.auth.userId : "";
    if (resident?.ok && String(requestRow.residentUserId) !== resident.context.auth.userId) return apiError("You can only manage requests for your own flat.", 403);
    if (action === "approve" || action === "reject") {
      if (!resident?.ok || requestRow.residentUserId.toString() !== resident.context.auth.userId) return apiError("Resident approval is required from the requested flat.", 403);
      if (requestRow.status !== "awaiting_resident") return apiError("This request is no longer awaiting approval.", 409);
      requestRow.status = action === "approve" ? "approved" : "rejected";
      requestRow.residentRespondedAt = new Date();
      requestRow.approvedBy = action === "approve" ? resident.context.auth.userId as never : null;
    } else if (action === "entry") {
      if (!watchman?.ok || requestRow.watchmanId.toString() !== watchman.context.auth.userId) return apiError("Only the assigned Watchman can confirm entry.", 403);
      if (requestRow.status !== "approved") return apiError("Only approved visitors can enter.", 409);
      requestRow.status = "entry_completed"; requestRow.actualEntryAt = new Date();
    } else if (action === "exit") {
      if (!watchman?.ok || requestRow.watchmanId.toString() !== watchman.context.auth.userId) return apiError("Only the assigned Watchman can confirm exit.", 403);
      if (requestRow.status !== "entry_completed") return apiError("Visitor entry must be confirmed first.", 409);
      requestRow.status = "exit_completed"; requestRow.exitAt = new Date();
    } else if (action === "emergency_entry") {
      if (!watchman?.ok || typeof body?.reason !== "string" || body.reason.trim().length < 10) return apiError("Emergency entry requires a detailed reason.", 400);
      if (!["awaiting_resident", "approved"].includes(requestRow.status)) return apiError("This request cannot be admitted.", 409);
      requestRow.status = "entry_completed"; requestRow.actualEntryAt = new Date(); requestRow.emergencyReason = body.reason.trim();
    } else {
      return apiError("Action must be approve, reject, entry, exit, or emergency_entry.", 400);
    }
    await requestRow.save();
    await writeAuditLog({ societyId, actorId, action: `visitor.${action}`, entityType: "VisitorRequest", entityId: requestId, before, after: requestRow.toObject(), reason: typeof body?.reason === "string" ? body.reason.trim() : "" });
    if (action === "approve" || action === "reject") await notifyUserBestEffort({ userId: String(requestRow.watchmanId), societyId, type: `visitor.${action}`, title: `Visitor ${action}d`, message: `The resident has ${action}d ${requestRow.visitorName}.`, metadata: { visitorRequestId: requestId }, idempotencyKey: `visitor-decision:${requestId}:${action}` }).catch(() => undefined);
    return apiSuccess({ request: requestRow }, `Visitor request ${action.replace("_", " ")} recorded.`, 200);
  } catch (error) {
    console.error("Update visitor request error:", error);
    return apiError("Internal server error.", 500);
  }
}
