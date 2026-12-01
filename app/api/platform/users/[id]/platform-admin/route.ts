import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import { getRequestId } from "@/app/lib/requestContext";
import User from "@/app/models/User";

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
    const rate = await checkRateLimit(
      `platform-user-platform-admin:${context.auth.userId}`,
      20,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid user ID.", 400);
    }

    if (id === context.auth.userId) {
      return apiError("You cannot modify your own platform admin status.", 403);
    }

    const body = await request.json().catch(() => null);
    const { platformAdmin, reason } = body ?? {};

    if (typeof platformAdmin !== "boolean") {
      return apiError("platformAdmin must be a boolean.", 400);
    }

    if (!reason || reason.trim().length < 3) {
      return apiError("A reason is required for platform admin changes.", 400);
    }

    const targetUser = await User.findById(id).select("platformAdmin name email").lean();

    if (!targetUser) {
      return apiError("User not found.", 404);
    }

    if (targetUser.platformAdmin === platformAdmin) {
      return apiSuccess(
        { platformAdmin: targetUser.platformAdmin },
        `User already ${platformAdmin ? "is" : "is not"} a platform admin.`,
        200
      );
    }

    if (!platformAdmin) {
      const platformAdminCount = await User.countDocuments({ platformAdmin: true });
      if (platformAdminCount <= 1) {
        return apiError("Cannot revoke the last platform administrator.", 409);
      }
    }

    const updated = await User.findByIdAndUpdate(
      id,
      { $set: { platformAdmin } },
      { new: true }
    ).select("platformAdmin name email").lean();

    await writeAuditLog({
      societyId: "platform",
      actorId: context.auth.userId,
      action: platformAdmin ? "platform_admin.granted" : "platform_admin.revoked",
      entityType: "User",
      entityId: id,
      before: { platformAdmin: targetUser.platformAdmin },
      after: { platformAdmin },
      reason: reason.trim(),
      requestId: getRequestId(request),
    });

    return apiSuccess(
      { platformAdmin: updated!.platformAdmin },
      `Platform admin access ${platformAdmin ? "granted" : "revoked"} successfully.`,
      200
    );
  } catch (error) {
    console.error("Platform admin management error:", error);
    return apiError("Internal server error.", 500);
  }
}