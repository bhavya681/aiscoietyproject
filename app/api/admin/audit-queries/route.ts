import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSocietyContext, requireSocietyPermission } from "@/app/lib/society";
import { validId } from "@/app/lib/security";
import AuditorQuery from "@/app/models/AuditorQuery";
import Bill from "@/app/models/Bill";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    if (gate.context.membershipRole === "resident" || gate.context.membershipRole === "watchman") return apiError("Auditor access required.", 403);
    const status = request.nextUrl.searchParams.get("status");
    const filter: Record<string, unknown> = { societyId: gate.context.societyId };
    if (status) filter.status = status;
    const queries = await AuditorQuery.find(filter).populate("raisedBy", "name email").populate("assignedTo", "name email").populate("relatedBillId", "billNumber flat").sort({ createdAt: -1 }).limit(100).lean();
    return apiSuccess({ queries }, "Auditor queries fetched.", 200);
  } catch (error) {
    console.error("Auditor queries error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "raise_audit_queries");
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.description !== "string" || body.description.trim().length < 10) return apiError("A detailed audit query is required.", 400);
    if (body.relatedBillId && (!validId(body.relatedBillId) || !(await Bill.exists({ _id: body.relatedBillId, societyId: gate.context.societyId })))) return apiError("Bill not found in this society.", 404);
    const queryNumber = `AQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const query = await AuditorQuery.create({ societyId: gate.context.societyId, queryNumber, relatedBillId: body.relatedBillId ?? null, relatedFlatId: body.relatedFlatId ?? null, chargeHeadId: body.chargeHeadId ?? null, description: body.description.trim(), supportingDocumentUrl: typeof body.supportingDocumentUrl === "string" ? body.supportingDocumentUrl.trim() : "", priority: typeof body.priority === "string" ? body.priority : "medium", raisedBy: gate.context.auth.userId, history: [{ action: "opened", note: body.description.trim(), actorId: gate.context.auth.userId }] });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "auditor_query.raised", entityType: "AuditorQuery", entityId: String(query._id), after: query.toObject(), reason: query.description });
    return apiSuccess({ query }, "Auditor query raised.", 201);
  } catch (error) {
    console.error("Raise auditor query error:", error);
    return apiError("Internal server error.", 500);
  }
}
