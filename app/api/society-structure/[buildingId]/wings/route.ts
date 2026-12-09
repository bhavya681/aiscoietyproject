import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import { validId } from "@/app/lib/hierarchy";
import { writeAuditLog } from "@/app/lib/audit";

type Ctx = { params: Promise<{ buildingId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { buildingId } = await params;
  if (!validId(buildingId)) return apiError("Invalid building id.", 400);
  if (!(await Building.exists({ _id: buildingId, societyId: gate.context.societyId }))) return apiError("Building not found.", 404);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) return apiError("Wing name is required.", 400);
  try {
    const wing = await Wing.create({ societyId: gate.context.societyId, buildingId, name: body.name.trim(), details: typeof body.details === "string" ? body.details.trim() : "" });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "wing.created", entityType: "Wing", entityId: String(wing._id), after: wing.toObject() });
    return apiSuccess({ wing: wing.toObject() }, "Wing created.", 201);
  } catch (error) { if ((error as { code?: number })?.code === 11000) return apiError("A wing with that name already exists in this building.", 409); return apiError("Internal server error.", 500); }
}
