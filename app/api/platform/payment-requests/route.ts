import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import PaymentRequest from "@/app/models/PaymentRequest";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);
    if (!gate.ok) return gate.response;
    const filter: Record<string, unknown> = {};
    const societyId = request.nextUrl.searchParams.get("societyId");
    const status = request.nextUrl.searchParams.get("status");
    if (societyId) filter.societyId = societyId;
    if (status && ["pending", "approved", "rejected", "cancelled"].includes(status)) filter.status = status;
    const requests = await PaymentRequest.find(filter)
      .populate("userId", "name email")
      .populate("societyId", "name slug")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return apiSuccess({ requests, canReview: true }, "Platform payment requests fetched.", 200);
  } catch (error) {
    console.error("Platform payment requests error:", error);
    return apiError("Internal server error.", 500);
  }
}
