import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSocietyContext, requireSocietyPermission } from "@/app/lib/society";
import PaymentConfiguration from "@/app/models/PaymentConfiguration";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    const config = await PaymentConfiguration.findOne({ societyId: gate.context.societyId, status: "approved" }).sort({ revision: -1, createdAt: -1 }).lean();
    return apiSuccess({ paymentConfig: config }, "Approved payment configuration fetched.", 200);
  } catch (error) {
    console.error("Payment config error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.upiId !== "string" || !/^[\w.-]+@[\w.-]+$/.test(body.upiId.trim())) return apiError("Enter a valid UPI ID.", 400);
    if (typeof body.accountHolderName !== "string" || !body.accountHolderName.trim()) return apiError("Account holder name is required.", 400);
    const latest = await PaymentConfiguration.findOne({ societyId: gate.context.societyId }).sort({ revision: -1 }).lean();
    const upiId = body.upiId.trim();
    const holder = body.accountHolderName.trim();
    const qrPayload = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(holder)}`;
    const config = await PaymentConfiguration.create({ societyId: gate.context.societyId, societyName: gate.context.society.name, upiId, accountHolderName: holder, bankDetails: body.bankDetails && typeof body.bankDetails === "object" ? body.bankDetails : {}, paymentInstructions: typeof body.paymentInstructions === "string" ? body.paymentInstructions.trim() : "", logoUrl: typeof body.logoUrl === "string" ? body.logoUrl.trim() : "", qrPayload, status: "pending", submittedBy: gate.context.auth.userId, revision: (latest?.revision ?? 0) + 1 });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "payment_config.submitted", entityType: "PaymentConfiguration", entityId: String(config._id), after: config.toObject() });
    return apiSuccess({ paymentConfig: config }, "Payment configuration submitted for platform review.", 201);
  } catch (error) {
    console.error("Submit payment config error:", error);
    return apiError("Internal server error.", 500);
  }
}
