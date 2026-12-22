import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { rupeesToPaise } from "@/app/lib/money";
import { generateFlatBills } from "@/app/lib/flatBillGeneration";

/** Generates one immutable bill and pending maintenance obligation per approved flat. */
export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const period = typeof body?.billingPeriod === "string" ? body.billingPeriod : "";
  const dueDate = typeof body?.dueDate === "string" ? new Date(body.dueDate) : new Date();
  if (Number.isNaN(dueDate.getTime())) return apiError("Due date is invalid.", 400);

  const fallbackPaise = body?.amount !== undefined
    ? (() => {
        try { return rupeesToPaise(body.amount as number | string); } catch { return null; }
      })()
    : null;
  const selected = Array.isArray(body?.flatIds)
    ? body.flatIds.filter((id): id is string => typeof id === "string")
    : [];

  try {
    const result = await generateFlatBills({
      societyId: gate.context.societyId,
      billingPeriod: period,
      dueDate,
      creatorId: gate.context.auth.userId,
      reason: typeof body?.reason === "string" && body.reason.trim()
        ? body.reason.trim()
        : `Maintenance for ${period}`,
      fallbackPaise: fallbackPaise ?? undefined,
      flatIds: selected,
      pricingPlanId: typeof body?.pricingPlanId === "string" ? body.pricingPlanId : undefined,
      usePricing: body?.usePricing !== false,
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
    return apiSuccess(result, "Flat-level maintenance bills generated.", 201);
  } catch (error) {
    if (error instanceof RangeError) return apiError(error.message, 400);
    if (error instanceof Error && error.message === "Society not found.") {
      return apiError(error.message, 404);
    }
    console.error("Flat-level bill generation error:", error);
    return apiError("Could not generate maintenance bills.", 500);
  }
}
