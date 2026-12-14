import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { requireSocietyPermission } from "@/app/lib/society";
import MaintenanceChargeHead from "@/app/models/MaintenanceChargeHead";
import MaintenanceRateRevision from "@/app/models/MaintenanceRateRevision";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const gate = await requireSocietyPermission(request, "approve_financials");
    if (!gate.ok) return gate.response;
    const { id } = await params;
    const revision = await MaintenanceRateRevision.findOne({ _id: id, societyId: gate.context.societyId });
    if (!revision) return apiError("Rate revision not found.", 404);
    if (revision.status !== "proposed") return apiError("This revision has already been reviewed.", 409);
    if (String(revision.proposedBy) === gate.context.auth.userId) return apiError("The person who proposed a revision cannot approve it.", 403);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = body?.action === "approve" || body?.action === "reject" ? body.action : null;
    if (!action) return apiError("Action must be approve or reject.", 400);
    if (action === "reject" && (typeof body?.reason !== "string" || body.reason.trim().length < 10)) return apiError("A detailed rejection reason is required.", 400);
    const before = revision.toObject();
    revision.status = action === "approve" ? "approved" : "rejected";
    revision.approvedBy = gate.context.auth.userId as never;
    revision.approvalDate = new Date();
    await revision.save();
    if (action === "approve") await MaintenanceChargeHead.updateOne({ _id: revision.chargeHeadId, societyId: gate.context.societyId }, { $set: { amountPaise: revision.newAmountPaise, effectiveFrom: revision.effectiveDate, approvalStatus: "approved", approvedBy: gate.context.auth.userId, approvedAt: new Date() } });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: `maintenance.rate_revision.${action}d`, entityType: "MaintenanceRateRevision", entityId: id, before, after: revision.toObject(), reason: typeof body?.reason === "string" ? body.reason.trim() : "" });
    return apiSuccess({ revision }, `Rate revision ${action}d.`, 200);
  } catch (error) {
    console.error("Review rate revision error:", error);
    return apiError("Internal server error.", 500);
  }
}
