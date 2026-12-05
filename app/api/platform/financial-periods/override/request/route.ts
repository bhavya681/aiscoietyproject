import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { getSocietyContext, requireSocietyAdmin } from "@/app/lib/society";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import { getRequestId } from "@/app/lib/requestContext";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import OverrideRequest from "@/app/models/OverrideRequest";
import FinancialPeriod from "@/app/models/FinancialPeriod";

export type OverrideOperation =
  | "bill_generation"
  | "bill_modification"
  | "payment_recording"
  | "payment_reversal"
  | "interest_calculation"
  | "interest_waiver"
  | "penalty_application"
  | "penalty_waiver"
  | "balance_restoration"
  | "financial_correction";

interface OverrideRequestBody {
  financialPeriodId: string;
  operation: OverrideOperation;
  reason: string;
  affectedRecordIds?: string[];
  maxUses?: number;
  expiresInHours?: number;
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `override-request:${context.auth.userId}`,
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

    const { financialPeriodId, operation, reason, affectedRecordIds, maxUses, expiresInHours } = rawBody as OverrideRequestBody;

    if (!financialPeriodId || !isValidObjectId(financialPeriodId)) {
      return apiError("Valid financialPeriodId is required.", 400);
    }

    const validOperations: OverrideOperation[] = [
      "bill_generation",
      "bill_modification",
      "payment_recording",
      "payment_reversal",
      "interest_calculation",
      "interest_waiver",
      "penalty_application",
      "penalty_waiver",
      "balance_restoration",
      "financial_correction",
    ];

    if (!validOperations.includes(operation)) {
      return apiError("Invalid operation.", 400);
    }

    if (!reason || reason.trim().length < 10) {
      return apiError("A detailed reason (minimum 10 characters) is required for override request.", 400);
    }

    const period = await FinancialPeriod.findOne({
      _id: financialPeriodId,
      societyId: context.societyId,
    }).lean();

    if (!period) {
      return apiError("Financial period not found.", 404);
    }

    if (period.status !== "locked") {
      return apiError("Override can only be requested for locked periods.", 409);
    }

    const existing = await OverrideRequest.findOne({
      societyId: context.societyId,
      financialPeriodId,
      requestedBy: context.auth.userId,
      status: "pending",
      operation,
    }).lean();

    if (existing) {
      return apiError("A pending override request already exists for this period and operation.", 409);
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + (expiresInHours ?? 24) * 60 * 60 * 1000);

    const overrideRequest = await OverrideRequest.create({
      societyId: context.societyId,
      financialPeriodId,
      requestedBy: context.auth.userId,
      requestedOperation: operation,
      reason: reason.trim(),
      affectedRecords: affectedRecordIds ?? [],
      status: "pending",
      expiresAt,
      maxUses: maxUses ?? 1,
    });

    await writeAuditLog({
      societyId: context.societyId,
      actorId: context.auth.userId,
      action: "override.requested",
      entityType: "OverrideRequest",
      entityId: String(overrideRequest._id),
      after: {
        financialPeriodId,
        operation,
        reason: reason.trim(),
        expiresAt: expiresAt.toISOString(),
        maxUses: maxUses ?? 1,
      },
      reason: reason.trim(),
      requestId: getRequestId(request),
    });

    return apiSuccess(
      { overrideRequest },
      "Override request submitted for platform admin review.",
      201
    );
  } catch (error) {
    console.error("Override request error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `override-request-list:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "20", 10), 50);

    const filter: Record<string, unknown> = {
      societyId: context.societyId,
      requestedBy: context.auth.userId,
    };

    if (status && ["pending", "approved", "rejected", "expired", "used"].includes(status)) {
      filter.status = status;
    }

    const skip = (page - 1) * limit;

    const [requests, total] = await Promise.all([
      OverrideRequest.find(filter)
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
    console.error("Get override requests error:", error);
    return apiError("Internal server error.", 500);
  }
}