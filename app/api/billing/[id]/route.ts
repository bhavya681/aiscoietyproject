import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { updateBill } from "@/app/lib/billingService";
import { isValidObjectId } from "@/app/lib/auth";
import { getSocietyContext } from "@/app/lib/society";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { editBillSchema } from "@/app/lib/validation";
import { writeAuditLog } from "@/app/lib/audit";
import { rupeesToPaise } from "@/app/lib/money";
import Bill from "@/app/models/Bill";
import {
  authorizeBillModification,
  type AdminScope,
} from "@/app/lib/adminAccess";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid bill id.", 400);
    }

    // Main/platform admins can open a bill from any society, including when
    // their account has no active society membership. Society admins remain
    // restricted to the active society context.
    const platformGate = await requirePlatformAdmin(request);
    let bill;

    if (platformGate.ok) {
      bill = await Bill.findById(id).lean();
    } else {
      const result = await getSocietyContext(request);

      if (!result.ok) {
        return apiError(result.message, result.status);
      }

      bill = await Bill.findOne({ _id: id, societyId: result.context.societyId }).lean();
    }

    if (!bill) {
      return apiError("Bill not found.", 404);
    }

    return apiSuccess({ bill }, "Bill retrieved successfully.", 200);
  } catch (error) {
    console.error("Get bill error:", error);

    return apiError("Internal server error.", 500);
  }
}

async function handleBillUpdate(
  request: NextRequest,
  bill: { _id: string; societyId: string; status: string; billingPeriod: string; paidPrincipalPaise: unknown; interestPaise: unknown; paidInterestPaise: unknown; waivedInterestPaise: unknown; penaltyPaise: unknown; paidPenaltyPaise: unknown; waivedPenaltyPaise: unknown },
  actorId: string,
  societyId: string,
  scope: AdminScope
) {
  const { id } = bill._id ? { id: String(bill._id) } : { id: "" };

  const rawBody = await request.json().catch(() => null);
  const parsed = editBillSchema.safeParse(rawBody);

  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid bill update.",
      400
    );
  }

  if (String(bill.status) === "paid") {
    return apiError("A paid bill cannot be modified.", 400);
  }

  if (scope === "society") {
    const { isPeriodLocked } = await import("@/app/lib/financialPeriodLocking");
    const locked = await isPeriodLocked(
      societyId,
      String(bill.billingPeriod)
    );
    if (locked) {
      return apiError(
        "This billing period is locked. Contact platform administrator for modifications.",
        409
      );
    }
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
    societyId,
    billId: String(bill._id),
    update,
    actorId,
  });

  if (!updated) {
    return apiError("Bill not found.", 404);
  }

  await writeAuditLog({
    societyId,
    actorId,
    action: "bill.modified",
    entityType: "Bill",
    entityId: String(bill._id),
    after: update,
  });

  return apiSuccess(
    { bill: updated },
    "Bill updated successfully.",
    200
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid bill id.", 400);
    }

    const authz = await authorizeBillModification(request, id);

    if (!authz.ok) {
      return authz.response;
    }

    const { scope } = authz;

    // Fetch the bill to get its societyId (platform admin may act on any society).
    const bill = await Bill.findById(id)
      .select("_id societyId status billingPeriod paidPrincipalPaise interestPaise paidInterestPaise waivedInterestPaise penaltyPaise paidPenaltyPaise waivedPenaltyPaise")
      .lean();

    if (!bill) {
      return apiError("Bill not found.", 404);
    }

    const societyId = String(bill.societyId);

    if (scope === "society") {
      const gate = await getSocietyContext(request);

      if (!gate.ok) {
        return apiError(gate.message, gate.status);
      }

      const { context } = gate;

      // Society admin must belong to the bill's society.
      if (context.societyId !== societyId) {
        return apiError(
          "You can only modify bills in your own society.",
          403
        );
      }

      return handleBillUpdate(
        request,
        bill as { _id: string; societyId: string; status: string; billingPeriod: string; paidPrincipalPaise: unknown; interestPaise: unknown; paidInterestPaise: unknown; waivedInterestPaise: unknown; penaltyPaise: unknown; paidPenaltyPaise: unknown; waivedPenaltyPaise: unknown },
        context.auth.userId,
        societyId,
        scope
      );
    }

    // Platform admin: cross-society, no society context needed.
    const platformGate = await requirePlatformAdmin(request);
    const actorId = platformGate.ok ? platformGate.context.auth.userId : "platform-admin";

    return handleBillUpdate(
      request,
      bill as { _id: string; societyId: string; status: string; billingPeriod: string; paidPrincipalPaise: unknown; interestPaise: unknown; paidInterestPaise: unknown; waivedInterestPaise: unknown; penaltyPaise: unknown; paidPenaltyPaise: unknown; waivedPenaltyPaise: unknown },
      actorId,
      societyId,
      scope
    );
  } catch (error) {
    console.error("Update bill error:", error);

    return apiError("Internal server error.", 500);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return PATCH(request, { params });
}
