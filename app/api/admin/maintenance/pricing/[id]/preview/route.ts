import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import { previewPricingPlan } from "@/app/lib/maintenancePricingService";
import { pricingPreviewSchema } from "@/app/lib/maintenancePricingValidation";

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request);
    if (!gate.ok) return gate.response;

    const body = await request.json().catch(() => ({}));
    const parsed = pricingPreviewSchema.safeParse(body ?? {});

    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message ?? "Invalid preview request.", 400);
    }

    const result = await previewPricingPlan(id, gate.access.societyId, {
      versionId: parsed.data.versionId,
      calculationDate: parseDate(parsed.data.calculationDate),
      includeFlats: parsed.data.includeFlats,
    });

    return apiSuccess(result, "Pricing preview calculated.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}