import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { validId } from "@/app/lib/hierarchy";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import User from "@/app/models/User";

export async function POST(request: NextRequest) {
  const gate = await getSocietyContext(request); if (!gate.ok) return apiError(gate.message, gate.status);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!validId(body?.flatId)) return apiError("A valid flat is required.", 400);
  const approved = await FlatMemberAssociation.exists({ societyId: gate.context.societyId, userId: gate.context.auth.userId, flatId: body.flatId, status: "approved" });
  if (!approved) return apiError("You do not have an approved association with that flat.", 403);
  await User.updateOne({ _id: gate.context.auth.userId }, { $set: { activeFlatId: body.flatId } });
  return apiSuccess({ activeFlatId: body.flatId }, "Active flat changed.", 200);
}
