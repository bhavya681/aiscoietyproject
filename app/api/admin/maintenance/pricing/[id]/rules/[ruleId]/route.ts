import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import {
  deletePricingRule,
  updatePricingRule,
} from "@/app/lib/maintenancePricingService";
import { pricingRuleInputSchema } from "@/app/lib/maintenancePricingValidation";

type Ctx = { params: Promise<{ id: string; ruleId: string }> };

export async function PATCH(
  request: NextRequest,
  { params }: Ctx
) {
  try {
    const { id, ruleId } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const body = await request.json().catch(() => null);
    const parsed = pricingRuleInputSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message ?? "Invalid pricing rule.", 400);
    }

    const result = await updatePricingRule(id, gate.access.societyId, ruleId, parsed.data, gate.access);
    return apiSuccess(result, "Pricing rule updated.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const { id, ruleId } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const result = await deletePricingRule(id, gate.access.societyId, ruleId, gate.access);
    return apiSuccess(result, "Pricing rule deleted.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}