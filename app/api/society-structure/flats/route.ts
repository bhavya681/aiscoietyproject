import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { getWingInSociety } from "@/app/lib/hierarchy";
import Flat from "@/app/models/Flat";
import { writeAuditLog } from "@/app/lib/audit";

const OCCUPANCY_STATUSES = ["owner_occupied", "rented", "vacant", "unknown"];
const PARKING_TYPES = ["open", "covered", "stilt", "basement", "secured", "other"];

function optionalArea(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return apiError("Request body is required.", 400);

  const buildingId = typeof body.buildingId === "string" ? body.buildingId : "";
  const wingId = typeof body.wingId === "string" ? body.wingId : "";
  const number = typeof body.number === "string" ? body.number.trim() : "";
  const bhkType = typeof body.bhkType === "string" ? body.bhkType.trim() : "";

  if (!buildingId || !wingId) return apiError("buildingId and wingId are required.", 400);
  if (!number) return apiError("Flat number is required.", 400);
  if (!bhkType) return apiError("BHK type is required.", 400);

  const wing = await getWingInSociety(wingId, gate.context.societyId);
  if (!wing || String(wing.buildingId) !== buildingId) {
    return apiError("Wing not found in this society.", 404);
  }

  const occupancyStatus =
    typeof body.occupancyStatus === "string" && OCCUPANCY_STATUSES.includes(body.occupancyStatus)
      ? body.occupancyStatus
      : "unknown";
  const parkingType =
    typeof body.parkingType === "string" && PARKING_TYPES.includes(body.parkingType)
      ? body.parkingType
      : null;

  try {
    const flat = await Flat.create({
      societyId: gate.context.societyId,
      buildingId,
      wingId,
      number,
      bhkType,
      carpetArea: optionalArea(body.carpetArea),
      builtupArea: optionalArea(body.builtupArea),
      occupancyStatus,
      parkingAvailable: Boolean(body.parkingAvailable ?? false),
      parkingSlots:
        Number.isInteger(body.parkingSlots) && (body.parkingSlots as number) >= 0
          ? (body.parkingSlots as number)
          : 0,
      parkingType,
      status: typeof body.status === "string" ? body.status : "vacant",
    });

    await writeAuditLog({
      societyId: gate.context.societyId,
      actorId: gate.context.auth.userId,
      action: "flat.created",
      entityType: "Flat",
      entityId: String(flat._id),
      after: flat.toObject(),
    });

    return apiSuccess({ flat: flat.toObject() }, "Flat created.", 201);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return apiError("A flat with that number already exists in this wing.", 409);
    }
    console.error("Create flat error:", error);
    return apiError("Internal server error.", 500);
  }
}