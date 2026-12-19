import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { generateBills } from "@/app/lib/billingService";
import { isValidObjectId } from "@/app/lib/auth";
import { rupeesToPaise } from "@/app/lib/money";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { generateBillsSchema } from "@/app/lib/validation";
import Society from "@/app/models/Society";

export async function POST(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);
    if (!gate.ok) return gate.response;

    const rate = await checkRateLimit(`platform-billing:${gate.context.auth.userId}`, 20, 60 * 1000);
    if (!rate.allowed) return apiError("Too many billing requests. Please try again later.", 429);

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const societyId = typeof body?.societyId === "string" ? body.societyId : "";
    const parsed = generateBillsSchema.safeParse(body);

    if (!societyId || !isValidObjectId(societyId)) return apiError("A valid societyId is required.", 400);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? "Invalid billing request.", 400);

    const society = await Society.findById(societyId).select("_id slug").lean();
    if (!society) return apiError("Society not found.", 404);

    const result = await generateBills({
      societyId,
      societySlug: society.slug,
      billingPeriod: parsed.data.billingPeriod,
      amountPaise: rupeesToPaise(parsed.data.amount ?? 0),
      dueDate: new Date(parsed.data.dueDate),
      creatorId: gate.context.auth.userId,
      userIds: parsed.data.userIds ?? parsed.data.memberIds,
      preview: parsed.data.preview,
      reason: parsed.data.reason,
      requestId: request.headers.get("x-request-id") ?? undefined,
      bypassFinancialLock: true,
    });

    return apiSuccess(result, result.preview ? "Bill preview prepared." : "Platform bills generated.", 200);
  } catch (error) {
    if (error instanceof RangeError) return apiError(error.message, 400);
    console.error("Platform bill generation error:", error);
    return apiError("Internal server error.", 500);
  }
}
