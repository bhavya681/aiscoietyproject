import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { Types } from "mongoose";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

export async function GET(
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
      `platform-user-detail:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid user ID.", 400);
    }

    const user = await User.findById(id)
      .select("name email phone address role platformAdmin activeSocietyId createdAt updatedAt")
      .lean();

    if (!user) {
      return apiError("User not found.", 404);
    }

    const memberships = await Membership.find({ userId: id })
      .populate("societyId", "name slug monthlyMaintenance address")
      .lean();

    const societyIds = memberships.map(m => String(m.societyId));
    const societies = await Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean();
    const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));

    const activeSociety = user.activeSocietyId ? societyMap.get(String(user.activeSocietyId)) : null;

    return apiSuccess(
      {
        user: {
          _id: String(user._id),
          name: user.name,
          email: user.email,
          phone: user.phone,
          address: user.address ?? "",
          role: user.role,
          platformAdmin: user.platformAdmin ?? false,
          activeSocietyId: user.activeSocietyId ? String(user.activeSocietyId) : null,
          activeSociety: activeSociety ? { _id: String(user.activeSocietyId), name: activeSociety.name, slug: activeSociety.slug } : null,
          memberships: memberships.map(m => ({
            _id: String(m._id),
            societyId: String(m.societyId),
            societyName: societyMap.get(String(m.societyId))?.name || "Unknown",
            societySlug: societyMap.get(String(m.societyId))?.slug || "unknown",
            role: m.role,
            flat: m.flat ?? "",
            status: m.status ?? "active",
            createdAt: m.createdAt,
          })),
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
      },
      "User details retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform user detail error:", error);
    return apiError("Internal server error.", 500);
  }
}