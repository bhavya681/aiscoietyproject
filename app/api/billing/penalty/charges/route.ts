import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { listPenaltyCharges } from "@/app/lib/penaltyEngine";

/** Lists penalty charges for the active society administrator. */
export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);
    if (!gate.ok) return gate.response;

    const billId = request.nextUrl.searchParams.get("billId") ?? undefined;
    const charges = await listPenaltyCharges(gate.context.societyId, billId);
    return apiSuccess({ charges }, "Penalty charges retrieved.", 200);
  } catch (error) {
    console.error("List penalty charges error:", error);
    return apiError("Internal server error.", 500);
  }
}
