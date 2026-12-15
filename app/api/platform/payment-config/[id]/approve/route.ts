import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import PaymentConfiguration from "@/app/models/PaymentConfiguration";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const gate = await requirePlatformAdmin(request);
    if (!gate.ok) return gate.response;
    const { id } = await params;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = body?.action === "approve" || body?.action === "reject" || body?.action === "suspend" ? body.action : null;
    if (!action) return apiError("Action must be approve, reject, or suspend.", 400);
    if ((action === "reject" || action === "suspend") && (typeof body?.reason !== "string" || body.reason.trim().length < 10)) return apiError("A detailed reason is required.", 400);
    const config = await PaymentConfiguration.findById(id);
    if (!config) return apiError("Payment configuration not found.", 404);
    const before = config.toObject();
    config.status = action === "approve" ? "approved" : action === "suspend" ? "suspended" : "rejected";
    config.reviewedBy = gate.context.auth.userId as never;
    config.reviewedAt = new Date();
    config.reviewReason = typeof body?.reason === "string" ? body.reason.trim() : "";
    await config.save();
    await writeAuditLog({ societyId: String(config.societyId), actorId: gate.context.auth.userId, action: `payment_config.${action}d`, entityType: "PaymentConfiguration", entityId: id, before, after: config.toObject(), reason: config.reviewReason });
    await notifyUserBestEffort({
      userId: String(config.submittedBy),
      societyId: String(config.societyId),
      type: `payment_config.${action}`,
      title: `Society payment account ${action}d`,
      message: action === "approve" ? "The society UPI account is approved and residents can submit UPI payment requests." : `The society UPI account was ${action}d${config.reviewReason ? `: ${config.reviewReason}` : "."}`,
      metadata: { paymentConfigId: id, link: "/admin?tab=financeControls" },
      idempotencyKey: `payment-config:${id}:${action}`,
    }).catch(() => undefined);
    return apiSuccess({ paymentConfig: config }, `Payment configuration ${action}d.`, 200);
  } catch (error) {
    console.error("Review payment config error:", error);
    return apiError("Internal server error.", 500);
  }
}
