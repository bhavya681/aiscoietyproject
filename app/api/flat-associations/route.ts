import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext, requireSocietyAdmin } from "@/app/lib/society";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation, { ASSOCIATION_RELATIONSHIPS } from "@/app/models/FlatMemberAssociation";
import { validId } from "@/app/lib/hierarchy";
import { notifySocietyAdminsBestEffort } from "@/app/lib/notifications";
import { flatAssociationRequestLink } from "@/app/lib/notificationLinks";

export async function GET(request: NextRequest) {
  const admin = await requireSocietyAdmin(request);
  if (admin.ok) {
    const associations = await FlatMemberAssociation.find({ societyId: admin.context.societyId })
      .populate("userId", "name email phone")
      .populate({ path: "flatId", select: "number bhkType status carpetArea builtupArea occupancyStatus parkingAvailable parkingSlots parkingType buildingId wingId", populate: [{ path: "buildingId", select: "name" }, { path: "wingId", select: "name" }] })
      .sort({ createdAt: -1 }).lean();
    return apiSuccess({ associations }, "Flat association requests fetched.", 200);
  }
  const context = await getSocietyContext(request);
  if (!context.ok) {
    const user = await getCurrentAuthenticatedUser(request);
    if (!user) return apiError(context.message, context.status);
    const associations = await FlatMemberAssociation.find({ userId: user.userId })
      .populate({ path: "flatId", select: "number bhkType status carpetArea builtupArea occupancyStatus parkingAvailable parkingSlots parkingType buildingId wingId", populate: [{ path: "buildingId", select: "name" }, { path: "wingId", select: "name" }] })
      .sort({ createdAt: -1 }).lean();
    return apiSuccess({ associations }, "Your flat association requests fetched.", 200);
  }
  const associations = await FlatMemberAssociation.find({ societyId: context.context.societyId, userId: context.context.auth.userId })
    .populate({ path: "flatId", select: "number bhkType status carpetArea builtupArea occupancyStatus parkingAvailable parkingSlots parkingType buildingId wingId", populate: [{ path: "buildingId", select: "name" }, { path: "wingId", select: "name" }] })
    .sort({ createdAt: -1 }).lean();
  return apiSuccess({ associations }, "Your flat associations fetched.", 200);
}

export async function POST(request: NextRequest) {
  const gate = await getSocietyContext(request);
  if (!gate.ok) return apiError(gate.message, gate.status);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !validId(body.flatId)) return apiError("A valid flat is required.", 400);
  if (typeof body.relationship !== "string" || !(ASSOCIATION_RELATIONSHIPS as readonly string[]).includes(body.relationship)) return apiError("Select a valid ownership or occupancy relationship.", 400);
  const flat = await Flat.findOne({ _id: body.flatId, societyId: gate.context.societyId, active: true }).lean();
  if (!flat) return apiError("That flat is not available in the active society.", 404);
  const existing = await FlatMemberAssociation.findOne({ societyId: gate.context.societyId, flatId: flat._id, userId: gate.context.auth.userId, status: { $in: ["pending", "approved"] } }).lean();
  if (existing) return apiError(existing.status === "approved" ? "You are already approved for this flat." : "A request for this flat is already pending.", 409);
  const association = await FlatMemberAssociation.create({ societyId: gate.context.societyId, flatId: flat._id, userId: gate.context.auth.userId, relationship: body.relationship, status: "pending", isPrimary: false });
  if (flat.status === "vacant") await Flat.updateOne({ _id: flat._id }, { $set: { status: "pending_approval" } });
  await notifySocietyAdminsBestEffort({
    societyId: gate.context.societyId,
    excludeUserId: gate.context.auth.userId,
    type: "flat_association.requested",
    title: "New flat assignment request",
    message: `${gate.context.account.name} submitted a flat association request. Tap to approve or reject.`,
    metadata: { associationId: String(association._id), flatId: String(flat._id), link: flatAssociationRequestLink(String(association._id)) },
    idempotencyKeyFor: (adminUserId) => `flat-request:${association._id}:${adminUserId}`,
  });
  return apiSuccess({ association }, "Flat association request submitted for approval.", 201);
}
