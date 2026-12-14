import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSocietyContext, requireSocietyPermission } from "@/app/lib/society";
import { validId } from "@/app/lib/security";
import Bill from "@/app/models/Bill";
import ChequeRecord, { CHEQUE_STATUSES } from "@/app/models/ChequeRecord";
import Flat from "@/app/models/Flat";
import User from "@/app/models/User";

export async function GET(request: NextRequest) {
  try {
    const gate = await getSocietyContext(request);
    if (!gate.ok) return apiError(gate.message, gate.status);
    const status = request.nextUrl.searchParams.get("status");
    const filter: Record<string, unknown> = { societyId: gate.context.societyId };
    if (status && (CHEQUE_STATUSES as readonly string[]).includes(status)) filter.status = status;
    const cheques = await ChequeRecord.find(filter).populate("userId", "name email").populate("flatId", "number").populate("billId", "billNumber").sort({ createdAt: -1 }).limit(100).lean();
    return apiSuccess({ cheques }, "Cheque records fetched.", 200);
  } catch (error) {
    console.error("Cheque records error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "prepare_financials");
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || !validId(body.userId) || typeof body.chequeNumber !== "string" || !body.chequeNumber.trim() || typeof body.bank !== "string" || !body.bank.trim()) return apiError("Resident, cheque number, and bank are required.", 400);
    const amountPaise = Number(body.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return apiError("amountPaise must be a positive integer.", 400);
    if (!(await User.exists({ _id: body.userId }))) return apiError("Resident account not found.", 404);
    if (body.flatId && (!validId(body.flatId) || !(await Flat.exists({ _id: body.flatId, societyId: gate.context.societyId })))) return apiError("Flat not found.", 404);
    if (body.billId && (!validId(body.billId) || !(await Bill.exists({ _id: body.billId, societyId: gate.context.societyId })))) return apiError("Bill not found.", 404);
    const chequeDate = new Date(typeof body.chequeDate === "string" ? body.chequeDate : "");
    if (Number.isNaN(chequeDate.getTime())) return apiError("A valid cheque date is required.", 400);
    const status = typeof body.status === "string" && (CHEQUE_STATUSES as readonly string[]).includes(body.status) ? body.status : "received";
    const record = await ChequeRecord.create({ societyId: gate.context.societyId, userId: body.userId, billId: body.billId ?? null, flatId: body.flatId ?? null, chequeNumber: body.chequeNumber.trim(), bank: body.bank.trim(), amountPaise, chequeDate, receivedDate: status === "received" ? new Date() : null, receivedBy: gate.context.auth.userId, status, remarks: typeof body.remarks === "string" ? body.remarks.trim() : "" });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "payment.cheque.created", entityType: "ChequeRecord", entityId: String(record._id), after: record.toObject() });
    return apiSuccess({ cheque: record }, "Cheque record created.", 201);
  } catch (error) {
    console.error("Create cheque error:", error);
    if ((error as { code?: number })?.code === 11000) return apiError("A cheque with this number and bank already exists.", 409);
    return apiError("Internal server error.", 500);
  }
}
