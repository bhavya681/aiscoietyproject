import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin, getSocietyContext } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import { writeAuditLog } from "@/app/lib/audit";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import { serializeHierarchy } from "@/app/lib/hierarchy";

export async function GET(request: NextRequest) {
  const gate = await getSocietyContext(request);
  if (!gate.ok) return apiError(gate.message, gate.status);
  await connectDB();
  const [buildings, wings, flats] = await Promise.all([
    Building.find({ societyId: gate.context.societyId }).sort({ name: 1 }).lean(),
    Wing.find({ societyId: gate.context.societyId }).sort({ name: 1 }).lean(),
    Flat.find({ societyId: gate.context.societyId }).sort({ number: 1 }).lean(),
  ]);
  return apiSuccess({ hierarchy: serializeHierarchy(buildings as never, wings as never, flats as never) }, "Society structure fetched.", 200);
}

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) return apiError("Building name is required.", 400);
  try {
    const building = await Building.create({ societyId: gate.context.societyId, name: body.name.trim(), details: typeof body.details === "string" ? body.details.trim() : "" });
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "building.created", entityType: "Building", entityId: String(building._id), after: building.toObject() });
    return apiSuccess({ building: building.toObject() }, "Building created.", 201);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return apiError("A building with that name already exists.", 409);
    console.error("Create building error:", error);
    return apiError("Internal server error.", 500);
  }
}
