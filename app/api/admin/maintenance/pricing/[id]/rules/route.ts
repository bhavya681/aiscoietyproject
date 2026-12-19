import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import {
  createPricingRule,
  getPricingPlanDetail,
} from "@/app/lib/maintenancePricingService";
import { pricingRuleInputSchema } from "@/app/lib/maintenancePricingValidation";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request);
    if (!gate.ok) return gate.response;

    const detail = await getPricingPlanDetail(id, gate.access.societyId);
    const rules = detail.currentVersion?.rules ?? [];
    return apiSuccess(
      {
        plan: detail.plan,
        version: detail.currentVersion
          ? {
              _id: detail.currentVersion._id,
              version: detail.currentVersion.version,
              status: detail.currentVersion.status,
              effectiveFrom: detail.currentVersion.effectiveFrom,
              effectiveTo: detail.currentVersion.effectiveTo,
            }
          : null,
        rules,
      },
      "Pricing rules fetched.",
      200
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 404);
  }
}

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const body = await request.json().catch(() => null);
    const parsed = pricingRuleInputSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message ?? "Invalid pricing rule.", 400);
    }

    const result = await createPricingRule(id, gate.access.societyId, parsed.data, gate.access);
    return apiSuccess(result, "Pricing rule added.", 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}