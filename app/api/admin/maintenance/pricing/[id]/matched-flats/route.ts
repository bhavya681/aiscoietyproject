import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import { getPricingMatchedFlats } from "@/app/lib/maintenancePricingService";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request);
    if (!gate.ok) return gate.response;

    const query = request.nextUrl.searchParams;
    const versionId = query.get("versionId") ?? undefined;
    const ruleId = query.get("ruleId") ?? undefined;
    const calculationDate = query.get("calculationDate") ?? undefined;

    if (versionId && !/^[0-9a-fA-F]{24}$/.test(versionId)) {
      return apiError("Invalid version id.", 400);
    }
    if (ruleId && !/^[0-9a-fA-F]{24}$/.test(ruleId)) {
      return apiError("Invalid rule id.", 400);
    }

    const date = calculationDate ? new Date(calculationDate) : undefined;
    if (calculationDate && Number.isNaN(date?.getTime())) {
      return apiError("Invalid calculation date.", 400);
    }

    const result = await getPricingMatchedFlats(id, gate.access.societyId, {
      versionId,
      ruleId,
      calculationDate: date,
    });

    return apiSuccess(result, "Matched flats fetched.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}