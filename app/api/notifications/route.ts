import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { isValidObjectId } from "@/app/lib/auth";
import { getUserNotifications, markNotificationRead } from "@/app/lib/notifications";

export async function GET(request: NextRequest) {
  try {
    const result = await getSocietyContext(request);

    if (!result.ok) {
      return apiError(result.message, result.status);
    }

    const { context } = result;
    const unreadOnly = request.nextUrl.searchParams.get("unreadOnly") === "true";
    const limit = parseInt(request.nextUrl.searchParams.get("limit") ?? "50", 10);

    const notifications = await getUserNotifications(
      context.auth.userId,
      context.societyId,
      { unreadOnly, limit }
    );

    return apiSuccess({ notifications }, "Notifications retrieved successfully.", 200);
  } catch (error) {
    console.error("Get notifications error:", error);
    return apiError("Internal server error.", 500);
  }
}