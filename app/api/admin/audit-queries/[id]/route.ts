import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { requireSocietyPermission } from "@/app/lib/society";
import AuditorQuery, { AUDITOR_QUERY_STATUSES } from "@/app/models/AuditorQuery";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const gate = await requireSocietyPermission(request, "audit_financials");
    if (!gate.ok) return gate.response;
    const { id } = await params;
    const query = await AuditorQuery.findOne({ _id: id, societyId: gate.context.societyId });
    if (!query) return apiError("Auditor query not found.", 404);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const status = typeof body?.status === "string" && (AUDITOR_QUERY_STATUSES as readonly string[]).includes(body.status) ? body.status : null;
    if (!status && typeof body?.response !== "string" && typeof body?.resolution !== "string") return apiError("A valid status, response, or resolution is required.", 400);
    const before = query.toObject();
    if (status) query.status = status as typeof query.status;
    if (typeof body?.response === "string") query.response = body.response.trim();
    if (typeof body?.resolution === "string") query.resolution = body.resolution.trim();
    if (typeof body?.assignedTo === "string") query.assignedTo = body.assignedTo as never;
    query.history.push({ action: status ?? "updated", note: typeof body?.note === "string" ? body.note.trim() : query.response || query.resolution, actorId: gate.context.auth.userId as never, at: new Date() });
    await query.save();
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: `auditor_query.${status ?? "updated"}`, entityType: "AuditorQuery", entityId: id, before, after: query.toObject(), reason: typeof body?.note === "string" ? body.note.trim() : "" });
    return apiSuccess({ query }, "Auditor query updated.", 200);
  } catch (error) {
    console.error("Update auditor query error:", error);
    return apiError("Internal server error.", 500);
  }
}
