import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import { validId } from "@/app/lib/hierarchy";
import { writeAuditLog } from "@/app/lib/audit";

type Ctx = { params: Promise<{ wingId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { wingId } = await params; if (!validId(wingId)) return apiError("Invalid wing id.", 400);
  const wing = await Wing.findOne({ _id: wingId, societyId: gate.context.societyId }); if (!wing) return apiError("Wing not found.", 404);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const before = wing.toObject();
  if (typeof body?.name === "string" && body.name.trim()) wing.name = body.name.trim();
  if (typeof body?.details === "string") wing.details = body.details.trim();
  if (typeof body?.active === "boolean") wing.active = body.active;
  try { await wing.save(); await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "wing.updated", entityType: "Wing", entityId: wingId, before, after: wing.toObject() }); return apiSuccess({ wing: wing.toObject() }, "Wing updated.", 200); } catch (error) { if ((error as { code?: number })?.code === 11000) return apiError("A wing with that name already exists in this building.", 409); return apiError("Internal server error.", 500); }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { wingId } = await params; if (!validId(wingId)) return apiError("Invalid wing id.", 400);
  const wing = await Wing.findOne({ _id: wingId, societyId: gate.context.societyId }); if (!wing) return apiError("Wing not found.", 404);
  const flats = await Flat.find({ societyId: gate.context.societyId, wingId }).distinct("_id");
  if (flats.length || await FlatMemberAssociation.exists({ societyId: gate.context.societyId, flatId: { $in: flats } })) return apiError("Only empty wings can be deleted. Deactivate it instead.", 409);
  await wing.deleteOne(); await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "wing.deleted", entityType: "Wing", entityId: wingId }); return apiSuccess({}, "Wing deleted.", 200);
}
