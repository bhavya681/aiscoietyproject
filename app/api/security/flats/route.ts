import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSecurityAdminContext, getWatchmanContext } from "@/app/lib/security";
import Flat from "@/app/models/Flat";

export async function GET(request: NextRequest) {
  try {
    const admin = await getSecurityAdminContext(request);
    const watchman = admin.ok ? null : await getWatchmanContext(request);
    if (admin.ok) {
      const flats = await Flat.find({ societyId: admin.context.societyId, active: true }).populate("buildingId", "name").populate("wingId", "name").sort({ number: 1 }).lean();
      return apiSuccess({ flats: flats.map((flat) => ({ _id: String(flat._id), number: flat.number, bhkType: flat.bhkType, building: typeof flat.buildingId === "object" && flat.buildingId ? (flat.buildingId as { name?: string }).name ?? "" : "", wing: typeof flat.wingId === "object" && flat.wingId ? (flat.wingId as { name?: string }).name ?? "" : "" })) }, "Security flats fetched.", 200);
    }
    if (!watchman?.ok) return watchman?.response ?? admin.response;
    const societyId = watchman.context.societyId;
    const flats = await Flat.find({ societyId, active: true }).populate("buildingId", "name").populate("wingId", "name").sort({ number: 1 }).lean();
    return apiSuccess({ flats: flats.map((flat) => ({ _id: String(flat._id), number: flat.number, bhkType: flat.bhkType, building: typeof flat.buildingId === "object" && flat.buildingId ? (flat.buildingId as { name?: string }).name ?? "" : "", wing: typeof flat.wingId === "object" && flat.wingId ? (flat.wingId as { name?: string }).name ?? "" : "" })) }, "Security flats fetched.", 200);
  } catch (error) {
    console.error("Security flats error:", error);
    return apiError("Internal server error.", 500);
  }
}
