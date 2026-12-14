import type { NextRequest } from "next/server";
import { apiSuccess } from "@/app/lib/apiResponse";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import RoleApplication from "@/app/models/RoleApplication";

export async function GET(request: NextRequest) {
  const gate = await requirePlatformAdmin(request);
  if (!gate.ok) return gate.response;
  const status = request.nextUrl.searchParams.get("status");
  const societyId = request.nextUrl.searchParams.get("societyId");
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (societyId) filter.societyId = societyId;
  const applications = await RoleApplication.find(filter)
    .populate("applicantId", "name email phone")
    .populate("societyId", "name")
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  return apiSuccess({ applications }, "Platform role applications fetched.", 200);
}
