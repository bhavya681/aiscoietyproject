import type { NextRequest } from "next/server";
import { apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import StructureSetupOperation from "@/app/models/StructureSetupOperation";

export async function GET(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") || 20), 1), 100);
  const history = await StructureSetupOperation.find({ societyId: gate.context.societyId }).sort({ createdAt: -1 }).limit(limit).select("source mode status summary validationErrors createdAt completedAt").lean();
  return apiSuccess({ history }, "Setup history fetched.", 200);
}
