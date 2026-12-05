import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { isValidObjectId } from "@/app/lib/auth";
import OverrideRequest from "@/app/models/OverrideRequest";
import FinancialPeriod from "@/app/models/FinancialPeriod";

interface CheckOverrideQuery {
  financialPeriodId: string;
  operation: string;
  recordId?: string;
}

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const { searchParams } = new URL(request.url);
    const financialPeriodId = searchParams.get("financialPeriodId");
    const operation = searchParams.get("operation");
    const recordId = searchParams.get("recordId");

    if (!financialPeriodId || !isValidObjectId(financialPeriodId)) {
      return apiError("Valid financialPeriodId is required.", 400);
    }

    if (!operation) {
      return apiError("Operation is required.", 400);
    }

    const period = await FinancialPeriod.findOne({
      _id: financialPeriodId,
      societyId: context.societyId,
    }).lean();

    if (!period) {
      return apiError("Financial period not found.", 404);
    }

    if (period.status !== "locked") {
      return apiSuccess(
        { allowed: true, reason: "Period is not locked" },
        "Period is not locked, no override needed.",
        200
      );
    }

    const override = await OverrideRequest.findOne({
      societyId: context.societyId,
      financialPeriodId,
      requestedOperation: operation,
      status: "approved",
      expiresAt: { $gt: new Date() },
      $expr: { $lt: ["$useCount", "$maxUses"] },
    }).lean();

    if (!override) {
      return apiSuccess(
        { allowed: false, reason: "No valid approved override found" },
        "Override not available for this operation.",
        200
      );
    }

    if (recordId && override.affectedRecords.length > 0 && !override.affectedRecords.includes(recordId)) {
      return apiSuccess(
        { allowed: false, reason: "Record not covered by override" },
        "This specific record is not covered by the approved override.",
        200
      );
    }

    return apiSuccess(
      {
        allowed: true,
        overrideId: String(override._id),
        expiresAt: override.expiresAt,
        remainingUses: override.maxUses - override.useCount,
        reason: "Approved override is valid",
      },
      "Override is valid for this operation.",
      200
    );
  } catch (error) {
    console.error("Check override error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const rawBody = await request.json().catch(() => null);

    if (!rawBody || typeof rawBody !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { financialPeriodId, operation, recordId } = rawBody as CheckOverrideQuery;

    if (!financialPeriodId || !isValidObjectId(financialPeriodId)) {
      return apiError("Valid financialPeriodId is required.", 400);
    }

    if (!operation) {
      return apiError("Operation is required.", 400);
    }

    const period = await FinancialPeriod.findOne({
      _id: financialPeriodId,
      societyId: context.societyId,
    }).lean();

    if (!period) {
      return apiError("Financial period not found.", 404);
    }

    if (period.status !== "locked") {
      return apiSuccess(
        { allowed: true, reason: "Period is not locked" },
        "Period is not locked, no override needed.",
        200
      );
    }

    const override = await OverrideRequest.findOne({
      societyId: context.societyId,
      financialPeriodId,
      requestedOperation: operation,
      status: "approved",
      expiresAt: { $gt: new Date() },
      $expr: { $lt: ["$useCount", "$maxUses"] },
    }).lean();

    if (!override) {
      return apiSuccess(
        { allowed: false, reason: "No valid approved override found" },
        "Override not available for this operation.",
        200
      );
    }

    if (recordId && override.affectedRecords.length > 0 && !override.affectedRecords.includes(recordId)) {
      return apiSuccess(
        { allowed: false, reason: "Record not covered by override" },
        "This specific record is not covered by the approved override.",
        200
      );
    }

    await OverrideRequest.updateOne(
      { _id: override._id },
      { $inc: { useCount: 1 }, $set: { usedAt: new Date() } }
    );

    return apiSuccess(
      {
        allowed: true,
        overrideId: String(override._id),
        expiresAt: override.expiresAt,
        remainingUses: override.maxUses - override.useCount - 1,
        reason: "Approved override consumed",
      },
      "Override consumed for this operation.",
      200
    );
  } catch (error) {
    console.error("Consume override error:", error);
    return apiError("Internal server error.", 500);
  }
}