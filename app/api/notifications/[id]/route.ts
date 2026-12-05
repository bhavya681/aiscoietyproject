import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { isValidObjectId } from "@/app/lib/auth";
import { markNotificationRead } from "@/app/lib/notifications";

export async function PATCH(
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
      return apiError("Invalid notification ID.", 400);
    }

    const success = await markNotificationRead(id, context.auth.userId);

    if (!success) {
      return apiError("Notification not found.", 404);
    }

    return apiSuccess({ success: true }, "Notification marked as read.", 200);
  } catch (error) {
    console.error("Mark notification read error:", error);
    return apiError("Internal server error.", 500);
  }
}