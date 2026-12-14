import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { requireSocietyPermission } from "@/app/lib/society";
import ChequeRecord, { CHEQUE_STATUSES } from "@/app/models/ChequeRecord";

type Context = { params: Promise<{ id: string }> };

const transitions: Record<string, readonly string[]> = {
  expected: ["received", "cancelled"],
  received: ["deposited", "cancelled", "bounced"],
  deposited: ["clearing_pending", "bounced"],
  clearing_pending: ["cleared", "bounced"],
  cleared: [],
  bounced: [],
  cancelled: [],
};

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");
    if (!gate.ok) return gate.response;
    const { id } = await params;
    const record = await ChequeRecord.findOne({ _id: id, societyId: gate.context.societyId });
    if (!record) return apiError("Cheque record not found.", 404);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const status = typeof body?.status === "string" ? body.status : "";
    if (!(CHEQUE_STATUSES as readonly string[]).includes(status)) return apiError("Invalid cheque status.", 400);
    if (!transitions[record.status]?.includes(status)) return apiError(`A cheque cannot move from ${record.status} to ${status}.`, 409);
    if (status === "bounced" && (typeof body?.bounceReason !== "string" || body.bounceReason.trim().length < 3)) return apiError("Bounce reason is required.", 400);
    const before = record.toObject();
    record.status = status as typeof record.status;
    if (status === "received") record.receivedDate = new Date();
    if (["deposited", "clearing_pending", "cleared"].includes(status)) { record.depositDate = record.depositDate ?? new Date(); record.depositReference = typeof body?.depositReference === "string" ? body.depositReference.trim() : record.depositReference; }
    if (status === "bounced") { record.bouncedAt = new Date(); record.bounceReason = String(body?.bounceReason ?? "").trim(); record.bounceChargePaise = Number.isSafeInteger(body?.bounceChargePaise) ? Number(body?.bounceChargePaise) : 0; }
    await record.save();
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: `payment.cheque.${status}`, entityType: "ChequeRecord", entityId: id, before, after: record.toObject(), reason: record.bounceReason });
    return apiSuccess({ cheque: record }, `Cheque marked ${status.replace("_", " ")}.`, 200);
  } catch (error) {
    console.error("Update cheque error:", error);
    return apiError("Internal server error.", 500);
  }
}
