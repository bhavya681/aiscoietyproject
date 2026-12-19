import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import {
  deletePricingPlan,
  getPricingPlanDetail,
  updatePricingPlan,
} from "@/app/lib/maintenancePricingService";
import { pricingPlanUpdateSchema } from "@/app/lib/maintenancePricingValidation";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request);
    if (!gate.ok) return gate.response;

    const detail = await getPricingPlanDetail(id, gate.access.societyId);
    return apiSuccess(detail, "Pricing plan fetched.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 404);
  }
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const body = await request.json().catch(() => null);
    const parsed = pricingPlanUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message ?? "Invalid pricing plan update.", 400);
    }

    const detail = await updatePricingPlan(id, gate.access.societyId, parsed.data, gate.access);
    return apiSuccess({ plan: detail }, "Pricing plan updated.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    await deletePricingPlan(id, gate.access.societyId, gate.access);
    return apiSuccess({}, "Pricing plan deleted.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 409);
  }
}