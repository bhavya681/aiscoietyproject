import { isValidObjectId } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { connectDB } from "@/app/lib/mongodb";
import { getSocietySummaries } from "@/app/lib/society";
import User from "@/app/models/User";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  try {
    // Identity always comes from the verified JWT, never from the client.
    const user = await getCurrentAuthenticatedUser(request);

    if (!user) {
      return apiError("Authentication required.", 401);
    }

    if (!isValidObjectId(user.userId)) {
      return apiError("User not found.", 404);
    }

    await connectDB();

    const profile = await User.findById(user.userId)
      .select("-password")
      .lean();

    if (!profile) {
      // Token is valid but the account was deleted.
      return apiError("User not found.", 404);
    }

    const societies = await getSocietySummaries(user.userId);
    const storedActiveSocietyId = profile.activeSocietyId
      ? String(profile.activeSocietyId)
      : null;
    const activeMemberships = societies.filter((society) => society.status !== "invited");

    const activeSociety =
      activeMemberships.find((society) => society._id === storedActiveSocietyId) ??
      activeMemberships.find((society) => society.role === "owner" || society.role === "admin") ??
      activeMemberships[0] ??
      null;
    const activeSocietyId = activeSociety?._id ?? null;

    // Repair legacy/stale accounts once the profile is read. Without this,
    // the UI can show a membership while society-scoped APIs still receive a
    // missing or deleted activeSocietyId and return 409/404.
    if (activeSocietyId !== storedActiveSocietyId) {
      await User.findByIdAndUpdate(user.userId, {
        activeSocietyId: activeSocietyId || null,
      });
    }

    return apiSuccess(
      {
        profile: {
          ...profile,
          _id: String(profile._id),
          activeSocietyId,
          activeSociety,
          societies,
        },
      },
      "Profile fetched.",
      200
    );
  } catch (error) {
    console.error("Profile error:", error);

    return apiError("Internal server error.", 500);
  }
}
