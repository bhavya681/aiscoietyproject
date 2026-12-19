import { z } from "zod";
import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import { activatePricingPlan } from "@/app/lib/maintenancePricingService";
import { objectIdSchema } from "@/app/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  versionId: objectIdSchema.optional(),
});

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body ?? {});

    if (!parsed.success) {
      return apiError("Invalid version id.", 400);
    }

    const detail = await activatePricingPlan(
      id,
      gate.access.societyId,
      gate.access,
      parsed.data.versionId
    );
    return apiSuccess({ plan: detail }, "Pricing plan activated.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return apiError(message, 400);
  }
}