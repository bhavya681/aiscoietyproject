import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import { getBuildingInSociety, validId } from "@/app/lib/hierarchy";
import { writeAuditLog } from "@/app/lib/audit";

type Ctx = { params: Promise<{ buildingId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { buildingId } = await params;
  if (!validId(buildingId)) return apiError("Invalid building id.", 400);
  const building = await getBuildingInSociety(buildingId, gate.context.societyId);
  if (!building) return apiError("Building not found.", 404);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const before = building.toObject();
  if (typeof body?.name === "string" && body.name.trim()) building.name = body.name.trim();
  if (typeof body?.details === "string") building.details = body.details.trim();
  if (typeof body?.active === "boolean") building.active = body.active;
  try {
    await building.save();
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "building.updated", entityType: "Building", entityId: buildingId, before, after: building.toObject() });
    return apiSuccess({ building: building.toObject() }, "Building updated.", 200);
  } catch (error) { if ((error as { code?: number })?.code === 11000) return apiError("A building with that name already exists.", 409); return apiError("Internal server error.", 500); }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { buildingId } = await params;
  if (!validId(buildingId)) return apiError("Invalid building id.", 400);
  const building = await getBuildingInSociety(buildingId, gate.context.societyId);
  if (!building) return apiError("Building not found.", 404);
  const [wingCount, flatCount, associationCount] = await Promise.all([
    Wing.countDocuments({ societyId: gate.context.societyId, buildingId }),
    Flat.countDocuments({ societyId: gate.context.societyId, buildingId }),
    FlatMemberAssociation.countDocuments({ societyId: gate.context.societyId, flatId: { $in: await Flat.find({ societyId: gate.context.societyId, buildingId }).distinct("_id") } }),
  ]);
  if (wingCount || flatCount || associationCount) return apiError("Only empty buildings can be deleted. Deactivate it instead.", 409);
  await building.deleteOne();
  await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "building.deleted", entityType: "Building", entityId: buildingId });
  return apiSuccess({}, "Building deleted.", 200);
}
