import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getBill, updateBill } from "@/app/lib/billingService";
import { isValidObjectId } from "@/app/lib/auth";
import { requireSocietyAdmin, getSocietyContext } from "@/app/lib/society";
import { editBillSchema } from "@/app/lib/validation";
import { writeAuditLog } from "@/app/lib/audit";
import { rupeesToPaise } from "@/app/lib/money";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid bill id.", 400);
    }

    const bill = await getBill({
      societyId: context.societyId,
      billId: id,
      userId: undefined,
    });

    if (!bill) {
      return apiError("Bill not found.", 404);
    }

    return apiSuccess({ bill }, "Bill retrieved successfully.", 200);
  } catch (error) {
    console.error("Get bill error:", error);

    return apiError("Internal server error.", 500);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const gate = await requireSocietyAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid bill id.", 400);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = editBillSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid bill update.",
        400
      );
    }

    const bill = await getBill({
      societyId: context.societyId,
      billId: id,
      userId: undefined,
    });

    if (!bill) {
      return apiError("Bill not found.", 404);
    }

    if (String(bill.status) === "paid") {
      return apiError("A paid bill cannot be modified.", 400);
    }

    const { isPeriodLocked } = await import("@/app/lib/financialPeriodLocking");
    const locked = await isPeriodLocked(
      context.societyId,
      String(bill.billingPeriod)
    );
    if (locked) {
      return apiError(
        "This billing period is locked. Contact platform administrator for modifications.",
        409
      );
    }

    const update: Record<string, unknown> = {};

    if (parsed.data.amount !== undefined) {
      const principalPaise = rupeesToPaise(parsed.data.amount);
      const paidPrincipal = Number(bill.paidPrincipalPaise ?? 0);

      if (principalPaise < paidPrincipal) {
        return apiError(
          "Amount cannot be lower than the amount already paid against this bill.",
          400
        );
      }

      const outstandingPrincipal = principalPaise - paidPrincipal;
      const interestDue = Math.max(
        0,
        Number(bill.interestPaise ?? 0) -
          Number(bill.paidInterestPaise ?? 0) -
          Number(bill.waivedInterestPaise ?? 0)
      );
      const penaltyDue = Math.max(
        0,
        Number(bill.penaltyPaise ?? 0) -
          Number(bill.paidPenaltyPaise ?? 0) -
          Number(bill.waivedPenaltyPaise ?? 0)
      );

      update.principalPaise = principalPaise;
      update.outstandingPrincipalPaise = outstandingPrincipal;
      update.totalPayablePaise =
        principalPaise + Number(bill.interestPaise ?? 0) + Number(bill.penaltyPaise ?? 0);
      update.outstandingPaise = outstandingPrincipal + interestDue + penaltyDue;
    }

    if (parsed.data.dueDate !== undefined) {
      update.dueDate = new Date(parsed.data.dueDate);
    }

    if (parsed.data.reason !== undefined) {
      update.reason = parsed.data.reason.trim();
    }

    if (parsed.data.status !== undefined) {
      update.status = parsed.data.status;
    }

    if (Object.keys(update).length === 0) {
      return apiError("No fields to update.", 400);
    }

    const updated = await updateBill({
      societyId: context.societyId,
      billId: id,
      update,
      actorId: context.auth.userId,
    });

    if (!updated) {
      return apiError("Bill not found.", 404);
    }

    await writeAuditLog({
      societyId: context.societyId,
      actorId: context.auth.userId,
      action: "bill.modified",
      entityType: "Bill",
      entityId: id,
      after: update,
    });

    return apiSuccess({ bill: updated }, "Bill updated successfully.", 200);
  } catch (error) {
    console.error("Update bill error:", error);

    return apiError("Internal server error.", 500);
  }
}
