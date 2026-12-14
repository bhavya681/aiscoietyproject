import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSocietyContext, requireSocietyPermission } from "@/app/lib/society";
import { validId } from "@/app/lib/security";
import MaintenanceChargeHead from "@/app/models/MaintenanceChargeHead";
import MaintenanceRateRevision from "@/app/models/MaintenanceRateRevision";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    const rows = await MaintenanceRateRevision.find({ societyId: gate.context.societyId }).populate("chargeHeadId", "name calculationType").populate("proposedBy", "name email").populate("approvedBy", "name email").sort({ effectiveDate: -1 }).limit(100).lean();
    return apiSuccess({ revisions: rows }, "Maintenance rate revisions fetched.", 200);
  } catch (error) {
    console.error("Rate revisions error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || !validId(body.chargeHeadId) || typeof body.reason !== "string" || body.reason.trim().length < 10) return apiError("Charge head and a detailed reason are required.", 400);
    const chargeHead = await MaintenanceChargeHead.findOne({ _id: body.chargeHeadId, societyId: gate.context.societyId }).lean();
    if (!chargeHead) return apiError("Charge head not found.", 404);
    const newAmountPaise = Number(body.newAmountPaise);
    if (!Number.isSafeInteger(newAmountPaise) || newAmountPaise < 0) return apiError("newAmountPaise must be a non-negative integer.", 400);
    const effectiveDate = new Date(typeof body.effectiveDate === "string" ? body.effectiveDate : "");
    if (Number.isNaN(effectiveDate.getTime())) return apiError("A valid effective date is required.", 400);
    const revision = await MaintenanceRateRevision.create({ societyId: gate.context.societyId, chargeHeadId: chargeHead._id, previousAmountPaise: chargeHead.amountPaise, newAmountPaise, effectiveDate, reason: body.reason.trim(), governmentReference: typeof body.governmentReference === "string" ? body.governmentReference.trim() : "", supportingDocumentUrl: typeof body.supportingDocumentUrl === "string" ? body.supportingDocumentUrl.trim() : "", meetingResolution: typeof body.meetingResolution === "string" ? body.meetingResolution.trim() : "", applicableFlats: Array.isArray(body.applicableFlats) ? body.applicableFlats.filter(validId) : [], remarks: typeof body.remarks === "string" ? body.remarks.trim() : "", footnotes: typeof body.footnotes === "string" ? body.footnotes.trim() : "", proposedBy: gate.context.auth.userId });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "maintenance.rate_revision.proposed", entityType: "MaintenanceRateRevision", entityId: String(revision._id), after: revision.toObject(), reason: revision.reason });
    return apiSuccess({ revision }, "Maintenance rate revision submitted.", 201);
  } catch (error) {
    console.error("Create rate revision error:", error);
    return apiError("Internal server error.", 500);
  }
}
