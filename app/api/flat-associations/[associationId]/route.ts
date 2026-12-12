import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Membership from "@/app/models/Membership";
import User from "@/app/models/User";
import { validId } from "@/app/lib/hierarchy";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";

type Ctx = { params: Promise<{ associationId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { associationId } = await params; if (!validId(associationId)) return apiError("Invalid association id.", 400);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = body?.action === "approve" || body?.action === "reject" ? body.action : null;
  if (!action) return apiError("Action must be approve or reject.", 400);
  const association = await FlatMemberAssociation.findOne({ _id: associationId, societyId: gate.context.societyId });
  if (!association) return apiError("Association request not found.", 404);
  if (association.status !== "pending") return apiError("This request has already been reviewed.", 409);
  const flat = await Flat.findOne({ _id: association.flatId, societyId: gate.context.societyId });
  if (!flat) return apiError("Flat not found.", 404);
  if (action === "approve") {
    const activePrimary = await FlatMemberAssociation.findOne({ societyId: gate.context.societyId, flatId: flat._id, status: "approved", isPrimary: true, _id: { $ne: association._id } }).lean();
    if (activePrimary && ["owner", "tenant"].includes(association.relationship)) return apiError("This flat already has a primary owner or tenant.", 409);
  }
  const result = await runInTransaction(async (session) => {
    association.status = action === "approve" ? "approved" : "rejected";
    association.isPrimary = action === "approve" && ["owner", "tenant"].includes(association.relationship);
    association.reviewedBy = gate.context.auth.userId as never;
    association.reviewedAt = new Date();
    association.remarks = typeof body?.remarks === "string" ? body.remarks.trim() : "";
    await association.save(session ? { session } : undefined);
    if (action === "approve") {
      await Membership.updateOne(
        { userId: association.userId, societyId: gate.context.societyId },
        { $set: { status: "active", flat: String(flat.number ?? "") } },
        session ? { session } : undefined
      );
      await User.findByIdAndUpdate(
        association.userId,
        { $set: { activeSocietyId: gate.context.societyId, activeFlatId: flat._id } },
        session ? { session } : undefined
      );
    }
    const approvedCount = await FlatMemberAssociation.countDocuments({ societyId: gate.context.societyId, flatId: flat._id, status: "approved" }).session(session ?? null);
    await Flat.updateOne({ _id: flat._id, societyId: gate.context.societyId }, { $set: { status: action === "approve" || approvedCount > 0 ? "occupied" : "vacant" } }, session ? { session } : undefined);
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: `flat_association.${action}d`, entityType: "FlatMemberAssociation", entityId: associationId, after: association.toObject(), reason: association.remarks }, session);
    return association;
  });
  const user = await User.findById(association.userId).select("_id").lean();
  if (user) await notifyUserBestEffort({ userId: String(user._id), societyId: gate.context.societyId, type: `flat_association.${action}d`, title: `Flat association ${action}d`, message: action === "approve" ? "Your flat association request was approved." : `Your flat association request was rejected${association.remarks ? `: ${association.remarks}` : "."}`, metadata: { associationId, link: "/my-flats" }, idempotencyKey: `flat-review:${associationId}:${action}` }).catch(() => undefined);
  return apiSuccess({ association: result }, `Association request ${action}d.`, 200);
}
