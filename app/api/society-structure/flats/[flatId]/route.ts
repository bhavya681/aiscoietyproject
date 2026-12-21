import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import { FLAT_STATUSES } from "@/app/models/Flat";
import { validId } from "@/app/lib/hierarchy";
import { writeAuditLog } from "@/app/lib/audit";

type Ctx = { params: Promise<{ flatId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { flatId } = await params; if (!validId(flatId)) return apiError("Invalid flat id.", 400);
  const flat = await Flat.findOne({ _id: flatId, societyId: gate.context.societyId }); if (!flat) return apiError("Flat not found.", 404);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null; const before = flat.toObject();
  if (typeof body?.number === "string" && body.number.trim()) flat.number = body.number.trim();
  if (typeof body?.bhkType === "string" && body.bhkType.trim()) flat.bhkType = body.bhkType.trim();
  if (typeof body?.carpetArea === "number" && body.carpetArea >= 0) flat.carpetArea = body.carpetArea;
  if (typeof body?.builtupArea === "number" && body.builtupArea >= 0) flat.builtupArea = body.builtupArea;
  if (typeof body?.occupancyStatus === "string" && ["owner_occupied", "rented", "vacant", "unknown"].includes(body.occupancyStatus)) {
    flat.occupancyStatus = body.occupancyStatus as typeof flat.occupancyStatus;
    flat.occupancyUpdatedAt = new Date();
    flat.occupancyUpdatedBy = gate.context.auth.userId;
  }
  if (typeof body?.parkingAvailable === "boolean") flat.parkingAvailable = body.parkingAvailable;
  if (typeof body?.parkingSlots === "number" && Number.isInteger(body.parkingSlots) && body.parkingSlots >= 0) flat.parkingSlots = body.parkingSlots;
  if (body?.parkingType === null || body?.parkingType === "") flat.parkingType = null;
  else if (typeof body?.parkingType === "string" && ["open", "covered", "stilt", "basement", "secured", "other"].includes(body.parkingType)) flat.parkingType = body.parkingType;
  if (body?.parkingNumber === null || body?.parkingNumber === "") flat.parkingNumber = null;
  else if (typeof body?.parkingNumber === "string" && body.parkingNumber.trim()) flat.parkingNumber = body.parkingNumber.trim();
  if (typeof body?.status === "string" && (FLAT_STATUSES as readonly string[]).includes(body.status)) flat.status = body.status as typeof flat.status;
  if (typeof body?.active === "boolean") flat.active = body.active;
  try { await flat.save(); await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "flat.updated", entityType: "Flat", entityId: flatId, before, after: flat.toObject() }); return apiSuccess({ flat: flat.toObject() }, "Flat updated.", 200); } catch (error) { if ((error as { code?: number })?.code === 11000) return apiError("A flat with that number already exists in this wing.", 409); return apiError("Internal server error.", 500); }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const { flatId } = await params; if (!validId(flatId)) return apiError("Invalid flat id.", 400);
  const flat = await Flat.findOne({ _id: flatId, societyId: gate.context.societyId }); if (!flat) return apiError("Flat not found.", 404);
  if (await FlatMemberAssociation.exists({ societyId: gate.context.societyId, flatId })) return apiError("Assigned flats cannot be deleted. Deactivate them instead.", 409);
  await flat.deleteOne(); await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "flat.deleted", entityType: "Flat", entityId: flatId }); return apiSuccess({}, "Flat deleted.", 200);
}
