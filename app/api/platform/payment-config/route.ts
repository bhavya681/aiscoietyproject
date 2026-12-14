import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import PaymentConfiguration from "@/app/models/PaymentConfiguration";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);
    if (!gate.ok) return gate.response;
    const societyId = request.nextUrl.searchParams.get("societyId");
    const filter: Record<string, unknown> = {};
    if (societyId) filter.societyId = societyId;
    const configurations = await PaymentConfiguration.find(filter).populate("societyId", "name slug").populate("submittedBy", "name email").sort({ status: 1, createdAt: -1 }).limit(100).lean();
    return apiSuccess({ configurations }, "Payment configurations fetched.", 200);
  } catch (error) {
    console.error("Platform payment config error:", error);
    return apiError("Internal server error.", 500);
  }
}
