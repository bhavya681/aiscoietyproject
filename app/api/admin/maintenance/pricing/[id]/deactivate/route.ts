import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import { deactivatePricingPlan } from "@/app/lib/maintenancePricingService";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const detail = await deactivatePricingPlan(id, gate.access.societyId, gate.access);
    return apiSuccess({ plan: detail }, "Pricing plan deactivated.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}