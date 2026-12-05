import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { z } from "zod";
import { writeAuditLog } from "@/app/lib/audit";
import Payment from "@/app/models/Payment";

const verifyPaymentSchema = z.object({
  verificationStatus: z.enum(["verified", "rejected"]),
  reason: z.string().min(3).max(500).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid payment ID.", 400);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = verifyPaymentSchema.safeParse(rawBody);

    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message ?? "Invalid verification request.",
        400
      );
    }

    const payment = await Payment.findById(id);

    if (!payment) {
      return apiError("Payment not found.", 404);
    }

    const previousStatus = payment.verificationStatus;
    const newStatus = parsed.data.verificationStatus;

    if (previousStatus === newStatus) {
      return apiError(`Payment is already ${newStatus}.`, 409);
    }

    payment.verificationStatus = newStatus;
    payment.verifiedBy = context.auth.userId;
    payment.verifiedAt = new Date();
    await payment.save();

    await writeAuditLog({
      societyId: payment.societyId ? String(payment.societyId) : "unknown",
      actorId: context.auth.userId,
      action: `payment.${newStatus}`,
      entityType: "Payment",
      entityId: payment._id.toString(),
      before: { verificationStatus: previousStatus },
      after: { verificationStatus: newStatus, verifiedBy: context.auth.userId, reason: parsed.data.reason },
      reason: parsed.data.reason,
    });

    return apiSuccess(
      {
        _id: payment._id,
        verificationStatus: payment.verificationStatus,
        verifiedBy: payment.verifiedBy,
        verifiedAt: payment.verifiedAt,
      },
      `Payment ${newStatus} successfully.`,
      200
    );
  } catch (error) {
    console.error("Payment verification error:", error);
    return apiError("Internal server error.", 500);
  }
}