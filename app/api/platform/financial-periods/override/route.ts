import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import { getRequestId } from "@/app/lib/requestContext";
import FinancialPeriod from "@/app/models/FinancialPeriod";

interface OverrideRequest {
  societyId: string;
  periodId: string;
  action: "unlock" | "lock";
  reason: string;
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `financial-period-override:${context.auth.userId}`,
      10,
      60 * 60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many override requests. Please try again later.", 429);
    }

    const rawBody = await request.json().catch(() => null);
    
    if (!rawBody || typeof rawBody !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { societyId, periodId, action, reason } = rawBody as OverrideRequest;

    if (!societyId || !isValidObjectId(societyId)) {
      return apiError("Valid societyId is required.", 400);
    }

    if (!periodId || !isValidObjectId(periodId)) {
      return apiError("Valid periodId is required.", 400);
    }

    if (!["unlock", "lock"].includes(action)) {
      return apiError("Action must be 'unlock' or 'lock'.", 400);
    }

    if (!reason || reason.trim().length < 10) {
      return apiError("A detailed reason (minimum 10 characters) is required for override.", 400);
    }

    const period = await FinancialPeriod.findOne({
      _id: periodId,
      societyId,
    }).lean();

    if (!period) {
      return apiError("Financial period not found.", 404);
    }

    if (action === "lock" && period.status === "locked") {
      return apiError("Period is already locked.", 409);
    }

    if (action === "unlock" && period.status === "open") {
      return apiError("Period is already unlocked.", 409);
    }

    const now = new Date();
    const updateData: Record<string, unknown> = {
      status: action === "unlock" ? "open" : "locked",
    };

    if (action === "unlock") {
      updateData.overrideApprovedAt = now;
      updateData.overrideApprovedBy = context.auth.userId;
      updateData.overrideApprovalReason = reason.trim();
      updateData.lockedAt = null;
      updateData.lockedBy = null;
      updateData.lockReason = "";
    } else {
      updateData.lockedAt = now;
      updateData.lockedBy = context.auth.userId;
      updateData.lockReason = reason.trim();
      updateData.overrideApprovedAt = null;
      updateData.overrideApprovedBy = null;
      updateData.overrideApprovalReason = "";
    }

    const updatedPeriod = await FinancialPeriod.findOneAndUpdate(
      { _id: periodId, societyId },
      { $set: updateData },
      { new: true }
    ).lean();

    await writeAuditLog({
      societyId,
      actorId: context.auth.userId,
      action: `financial_period.${action}_override`,
      entityType: "FinancialPeriod",
      entityId: periodId,
      before: {
        status: period.status,
        lockedAt: period.lockedAt,
        lockedBy: period.lockedBy,
        lockReason: period.lockReason,
        overrideRequestedAt: period.overrideRequestedAt,
        overrideRequestedBy: period.overrideRequestedBy,
        overrideReason: period.overrideReason,
        overrideApprovedAt: period.overrideApprovedAt,
        overrideApprovedBy: period.overrideApprovedBy,
        overrideApprovalReason: period.overrideApprovalReason,
      },
      after: {
        status: updatedPeriod?.status,
        lockedAt: updatedPeriod?.lockedAt,
        lockedBy: updatedPeriod?.lockedBy,
        lockReason: updatedPeriod?.lockReason,
        overrideApprovedAt: updatedPeriod?.overrideApprovedAt,
        overrideApprovedBy: updatedPeriod?.overrideApprovedBy,
        overrideApprovalReason: updatedPeriod?.overrideApprovalReason,
      },
      reason: reason.trim(),
      requestId: getRequestId(request),
    });

    return apiSuccess(
      { period: updatedPeriod },
      `Financial period ${action}ed successfully.`,
      200
    );
  } catch (error) {
    console.error("Financial period override error:", error);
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
      `financial-period-override-history:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { searchParams } = new URL(request.url);
    const societyId = searchParams.get("societyId");
    const periodId = searchParams.get("periodId");

    if (!societyId || !isValidObjectId(societyId)) {
      return apiError("Valid societyId is required.", 400);
    }

    const { default: AuditLog } = await import("@/app/models/AuditLog");

    const filter: Record<string, unknown> = {
      societyId,
      action: { $in: ["financial_period.unlock_override", "financial_period.lock_override"] },
    };

    if (periodId && isValidObjectId(periodId)) {
      filter.entityId = periodId;
    }

    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return apiSuccess({ logs }, "Override history retrieved.", 200);
  } catch (error) {
    console.error("Get override history error:", error);
    return apiError("Internal server error.", 500);
  }
}