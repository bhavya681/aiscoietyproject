import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Membership from "@/app/models/Membership";
import User from "@/app/models/User";
import SocietyAdminTransfer from "@/app/models/SocietyAdminTransfer";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import { validId } from "@/app/lib/hierarchy";

export async function GET(request: NextRequest) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const members = await Membership.find({ societyId: gate.context.societyId, status: "active" }).populate("userId", "name email phone").sort({ createdAt: 1 }).lean();
  const current = members.find((member) => member.role === "admin" || member.role === "owner");
  const transfers = await SocietyAdminTransfer.find({ societyId: gate.context.societyId }).sort({ createdAt: -1 }).limit(20).lean();
  return apiSuccess({ currentAdmin: current ?? null, eligibleMembers: members.filter((member) => String(member.userId?._id ?? member.userId) !== gate.context.auth.userId), transfers }, "Society administration data fetched.", 200);
}

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  if (!(["owner", "admin"] as string[]).includes(gate.context.membershipRole)) return apiError("Only the current society administrator can transfer this role.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!validId(body?.toUserId) || body.toUserId === gate.context.auth.userId) return apiError("Choose another active society member.", 400);
  const target = await Membership.findOne({ societyId: gate.context.societyId, userId: body.toUserId, status: "active" });
  if (!target) return apiError("The selected user is not an active member of this society.", 404);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const transfer = await runInTransaction(async (session) => {
    await Membership.updateMany({ societyId: gate.context.societyId, status: "active", role: { $in: ["owner", "admin"] } }, { $set: { role: "resident" } }, session ? { session } : undefined);
    await Membership.updateOne({ _id: target._id, societyId: gate.context.societyId, status: "active" }, { $set: { role: "admin" } }, session ? { session } : undefined);
    const record = await SocietyAdminTransfer.create([{ societyId: gate.context.societyId, fromUserId: gate.context.auth.userId, toUserId: body.toUserId, status: "completed", reason, completedAt: new Date() }], session ? { session } : undefined);
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "society_admin.transferred", entityType: "SocietyAdminTransfer", entityId: String(record[0]._id), before: { fromUserId: gate.context.auth.userId }, after: { toUserId: body.toUserId }, reason }, session);
    return record[0];
  });
  await notifyUserBestEffort({ userId: gate.context.auth.userId, societyId: gate.context.societyId, type: "society_admin.transfer_completed", title: "Society admin role transferred", message: "You are now a regular society member.", metadata: { transferId: String(transfer._id) }, idempotencyKey: `admin-transfer:from:${transfer._id}` }).catch(() => undefined);
  await notifyUserBestEffort({ userId: String(body.toUserId), societyId: gate.context.societyId, type: "society_admin.transfer_completed", title: "You are the new society admin", message: "Society administration has been transferred to you.", metadata: { transferId: String(transfer._id) }, idempotencyKey: `admin-transfer:to:${transfer._id}` }).catch(() => undefined);
  return apiSuccess({ transfer }, "Society admin role transferred.", 200);
}
