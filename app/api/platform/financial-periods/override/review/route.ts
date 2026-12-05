import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import { getRequestId } from "@/app/lib/requestContext";
import OverrideRequest from "@/app/models/OverrideRequest";
import FinancialPeriod from "@/app/models/FinancialPeriod";

interface ReviewBody {
  requestId: string;
  action: "approve" | "reject";
  reason: string;
  maxUses?: number;
  expiresInHours?: number;
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `override-review:${context.auth.userId}`,
      20,
      60 * 60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many review requests. Please try again later.", 429);
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { requestId, action, reason, maxUses, expiresInHours } = rawBody as ReviewBody;

    if (!requestId || !isValidObjectId(requestId)) {
      return apiError("Valid requestId is required.", 400);
    }

    if (!["approve", "reject"].includes(action)) {
      return apiError("Action must be 'approve' or 'reject'.", 400);
    }

    if (!reason || reason.trim().length < 10) {
      return apiError("A detailed reason (minimum 10 characters) is required for review decision.", 400);
    }

    const overrideRequest = await OverrideRequest.findById(requestId).lean();

    if (!overrideRequest) {
      return apiError("Override request not found.", 404);
    }

    if (overrideRequest.status !== "pending") {
      return apiError(`This request has already been ${overrideRequest.status}.`, 409);
    }

    if (new Date(overrideRequest.expiresAt) < new Date()) {
      await OverrideRequest.updateOne(
        { _id: requestId },
        { $set: { status: "expired" } }
      );
      return apiError("This override request has expired.", 409);
    }

    const now = new Date();
    const updateData: Record<string, unknown> = {
      status: action === "approve" ? "approved" : "rejected",
      reviewedBy: context.auth.userId,
      reviewedAt: now,
      reviewReason: reason.trim(),
    };

    if (action === "approve") {
      const newExpiresAt = expiresInHours
        ? new Date(now.getTime() + expiresInHours * 60 * 60 * 1000)
        : overrideRequest.expiresAt;
      updateData.expiresAt = newExpiresAt;
      if (maxUses !== undefined) updateData.maxUses = maxUses;
    }

    const updated = await OverrideRequest.findOneAndUpdate(
      { _id: requestId, status: "pending" },
      { $set: updateData },
      { new: true }
    ).lean();

    if (!updated) {
      return apiError("Failed to update override request.", 500);
    }

    await writeAuditLog({
      societyId: String(overrideRequest.societyId),
      actorId: context.auth.userId,
      action: `override.${action}`,
      entityType: "OverrideRequest",
      entityId: requestId,
      before: {
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
        reviewReason: "",
      },
      after: {
        status: updated.status,
        reviewedBy: String(context.auth.userId),
        reviewedAt: now.toISOString(),
        reviewReason: reason.trim(),
        expiresAt: updated.expiresAt,
        maxUses: updated.maxUses,
      },
      reason: reason.trim(),
      requestId: getRequestId(request),
    });

    return apiSuccess(
      { overrideRequest: updated },
      `Override request ${action}d successfully.`,
      200
    );
  } catch (error) {
    console.error("Override review error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `override-review-list:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { searchParams } = new URL(request.url);
    const societyId = searchParams.get("societyId");
    const status = searchParams.get("status");
    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "20", 10), 50);

    if (!societyId || !isValidObjectId(societyId)) {
      return apiError("Valid societyId is required.", 400);
    }

    const filter: Record<string, unknown> = { societyId };

    if (status && ["pending", "approved", "rejected", "expired", "used"].includes(status)) {
      filter.status = status;
    }

    const skip = (page - 1) * limit;

    const [requests, total] = await Promise.all([
      OverrideRequest.find(filter)
        .populate("requestedBy", "name email")
        .populate("reviewedBy", "name email")
        .populate("financialPeriodId", "financialYear month periodStart periodEnd status")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OverrideRequest.countDocuments(filter),
    ]);

    return apiSuccess(
      {
        requests,
        total,
        page,
        limit,
      },
      "Override requests retrieved.",
      200
    );
  } catch (error) {
    console.error("Get override requests for review error:", error);
    return apiError("Internal server error.", 500);
  }
}