import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";

export async function GET(request: NextRequest) {
  const gate = await getSocietyContext(request); if (!gate.ok) return apiError(gate.message, gate.status);
  const associations = await FlatMemberAssociation.find({ societyId: gate.context.societyId, userId: gate.context.auth.userId })
    .populate({ path: "flatId", populate: [{ path: "buildingId", select: "name" }, { path: "wingId", select: "name" }] }).lean();
  const approvedAssociations = associations.filter((item) => item.status === "approved");
  const flatIds = approvedAssociations.map((item) => item.flatId && typeof item.flatId === "object" ? (item.flatId as { _id: unknown })._id : item.flatId).filter(Boolean);
  const [bills, maintenance] = await Promise.all([
    Bill.find({ societyId: gate.context.societyId, userId: gate.context.auth.userId, flatId: { $in: flatIds } }).sort({ dueDate: -1 }).lean(),
    Maintenance.find({ societyId: gate.context.societyId, userId: gate.context.auth.userId, flatId: { $in: flatIds } }).sort({ dueDate: -1 }).lean(),
  ]);
  return apiSuccess({ society: gate.context.society, flats: approvedAssociations, associations, bills, maintenance }, "My flats fetched.", 200);
}
