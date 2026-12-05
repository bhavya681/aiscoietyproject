import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { rupeesToPaise } from "@/app/lib/money";
import { getRequestId } from "@/app/lib/requestContext";
import { getSocietyContext, requireSocietyAdmin } from "@/app/lib/society";
import { penaltyConfigSchema } from "@/app/lib/validation";
import { createPenaltyConfig, listPenaltyConfigs } from "@/app/lib/penaltyEngine";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);
    if (!result.ok) return apiError(result.message, result.status);
    const configs = await listPenaltyConfigs(result.context.societyId);
    return apiSuccess({ configurations: configs }, "Penalty configurations retrieved.", 200);
  } catch (error) {
    console.error("List penalty configs error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);
    if (!gate.ok) return gate.response;
    const { context } = gate;
    const rawBody = await request.json().catch(() => null);
    const parsed = penaltyConfigSchema.safeParse(rawBody);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? "Invalid penalty configuration.", 400);

    let fixedAmountPaise: number | undefined;
    let percentBasisPoints: number | undefined;
    if (parsed.data.mode === "fixed") {
      try { fixedAmountPaise = rupeesToPaise(parsed.data.fixedAmount ?? 0); } catch { return apiError("Invalid fixed amount.", 400); }
      if (fixedAmountPaise <= 0) return apiError("Fixed penalty amount must be greater than zero.", 400);
    } else {
      const raw = String(parsed.data.percent ?? "").trim();
      if (!/^\d+(\.\d{1,2})?$/.test(raw)) return apiError("Invalid penalty percent.", 400);
      const [p, f = ""] = raw.split(".");
      percentBasisPoints = Number(p) * 100 + Number(f.padEnd(2, "0"));
      if (!Number.isSafeInteger(percentBasisPoints) || percentBasisPoints <= 0 || percentBasisPoints > 100000) {
        return apiError("Penalty percent must be between 0 and 1000%.", 400);
      }
    }

    const config = await createPenaltyConfig({
      societyId: context.societyId,
      actorId: context.auth.userId,
      effectiveFrom: parsed.data.effectiveFrom,
      effectiveTo: parsed.data.effectiveTo ?? null,
      mode: parsed.data.mode,
      fixedAmountPaise,
      percentBasisPoints,
      gracePeriodDays: parsed.data.gracePeriodDays,
      description: parsed.data.description,
      reason: parsed.data.reason,
      requestId: getRequestId(request),
    });

    return apiSuccess({ configuration: config }, "Penalty configuration created.", 201);
  } catch (error) {
    console.error("Create penalty config error:", error);
    return apiError(error instanceof RangeError ? error.message : "Internal server error.", error instanceof RangeError ? 400 : 500);
  }
}
