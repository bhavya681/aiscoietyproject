import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSecurityAdminContext, getWatchmanContext, validId } from "@/app/lib/security";
import { getSocietyContext } from "@/app/lib/society";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import VisitorRequest from "@/app/models/VisitorRequest";

async function populateRows(filter: Record<string, unknown>) {
  return VisitorRequest.find(filter).populate("flatId", "number bhkType buildingId wingId").populate("residentUserId", "name phone email").populate("watchmanId", "name phone").sort({ requestedAt: -1 }).limit(100).lean();
}

export async function GET(request: NextRequest) {
  try {
    const admin = await getSecurityAdminContext(request);
    if (admin.ok) return apiSuccess({ requests: await populateRows({ societyId: admin.context.societyId }) }, "Visitor requests fetched.", 200);
    const watchman = await getWatchmanContext(request);
    if (watchman.ok) return apiSuccess({ requests: await populateRows({ societyId: watchman.context.societyId, status: { $in: ["awaiting_resident", "approved", "entry_completed"] } }) }, "Gate requests fetched.", 200);
    const resident = await getSocietyContext(request);
    if (!resident.ok) return apiError(resident.message, resident.status);
    return apiSuccess({ requests: await populateRows({ societyId: resident.context.societyId, residentUserId: resident.context.auth.userId }) }, "Your visitor requests fetched.", 200);
  } catch (error) {
    console.error("Visitor requests error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await getWatchmanContext(request);
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || !validId(body.flatId) || typeof body.visitorName !== "string" || !body.visitorName.trim()) return apiError("A valid flat and visitor name are required.", 400);
    const flat = await Flat.findOne({ _id: body.flatId, societyId: gate.context.societyId, active: true }).lean();
    if (!flat) return apiError("Flat not found in this society.", 404);
    const association = await FlatMemberAssociation.findOne({ societyId: gate.context.societyId, flatId: flat._id, status: "approved" }).sort({ isPrimary: -1, createdAt: 1 }).lean();
    if (!association) return apiError("This flat has no approved resident to receive the request.", 409);
    const requestRow = await VisitorRequest.create({ societyId: gate.context.societyId, flatId: flat._id, residentUserId: association.userId, watchmanId: gate.context.auth.userId, visitorName: body.visitorName.trim(), visitorPhone: typeof body.visitorPhone === "string" ? body.visitorPhone.trim() : "", deliveryCompany: typeof body.deliveryCompany === "string" ? body.deliveryCompany.trim() : "", deliveryCategory: typeof body.deliveryCategory === "string" ? body.deliveryCategory.trim() : "visitor", purpose: typeof body.purpose === "string" ? body.purpose.trim() : "", vehicleNumber: typeof body.vehicleNumber === "string" ? body.vehicleNumber.trim() : "", photoUrl: typeof body.photoUrl === "string" ? body.photoUrl.trim() : "", status: "awaiting_resident" });
    await notifyUserBestEffort({ userId: String(association.userId), societyId: gate.context.societyId, type: "visitor.requested", title: "Visitor approval needed", message: `${body.visitorName.trim()} is waiting at the gate for flat ${flat.number}.`, metadata: { visitorRequestId: String(requestRow._id), link: "/security-visitors" }, idempotencyKey: `visitor-request:${requestRow._id}` }).catch(() => undefined);
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "visitor.requested", entityType: "VisitorRequest", entityId: String(requestRow._id), after: requestRow.toObject() });
    return apiSuccess({ request: requestRow }, "Visitor approval request sent.", 201);
  } catch (error) {
    console.error("Create visitor request error:", error);
    return apiError("Internal server error.", 500);
  }
}
