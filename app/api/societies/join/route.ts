import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { connectDB } from "@/app/lib/mongodb";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import User from "@/app/models/User";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation, { ASSOCIATION_RELATIONSHIPS } from "@/app/models/FlatMemberAssociation";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import { serializeHierarchy } from "@/app/lib/hierarchy";
import { checkRateLimit, getClientIp } from "@/app/lib/rateLimit";

export async function GET(request: NextRequest) {
  try {
    const rate = await checkRateLimit(`join-preview:ip:${getClientIp(request.headers)}`, 30, 15 * 60 * 1000);
    if (!rate.allowed) return apiError("Too many join preview requests. Please try again later.", 429);

    await connectDB();
    const inviteCode = request.nextUrl.searchParams.get("inviteCode")?.trim().toUpperCase();

    if (!inviteCode) return apiError("An invite code is required.", 400);

    const society = await Society.findOne({ inviteCode: inviteCode }).select("_id name slug").lean();
    if (!society) return apiError("No society matches that invite code.", 404);

    const [buildings, wings, flats] = await Promise.all([
      Building.find({ societyId: society._id, active: true }).sort({ name: 1 }).lean(),
      Wing.find({ societyId: society._id, active: true }).sort({ name: 1 }).lean(),
      Flat.find({ societyId: society._id, active: true }).sort({ number: 1 }).lean(),
    ]);

    return apiSuccess(
      {
        society: { _id: String(society._id), name: society.name, slug: society.slug },
        hierarchy: serializeHierarchy(buildings as never, wings as never, flats as never),
      },
      "Society and available flats fetched.",
      200
    );
  } catch (error) {
    console.error("Join society preview error:", error);
    return apiError("Internal server error.", 500);
  }
}

/**
 * Joins an existing society using its invite code.
 *
 * New residents join through a flat-assignment request. The membership remains
 * invited until a society admin approves the selected flat.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentAuthenticatedUser(request);

    if (!user) {
      return apiError("Authentication required.", 401);
    }

    if (!isValidObjectId(user.userId)) {
      return apiError("Account not found.", 404);
    }

    await connectDB();

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { inviteCode, flatId, relationship } = body as Record<string, unknown>;

    if (typeof inviteCode !== "string" || !inviteCode.trim()) {
      return apiError("An invite code is required.", 400);
    }

    if (typeof flatId !== "string" || !isValidObjectId(flatId)) {
      return apiError("Select a valid building, wing and flat before joining.", 400);
    }

    if (
      typeof relationship !== "string" ||
      !(ASSOCIATION_RELATIONSHIPS as readonly string[]).includes(relationship)
    ) {
      return apiError("Select how you are connected to this flat.", 400);
    }

    const normalizedCode = inviteCode.trim().toUpperCase();

    const society = await Society.findOne({ inviteCode: normalizedCode }).lean();

    if (!society) {
      return apiError("No society matches that invite code.", 404);
    }

    const flat = await Flat.findOne({
      _id: flatId,
      societyId: society._id,
      active: true,
    }).lean();

    if (!flat) return apiError("That flat is not available in this society.", 404);

    const existing = await Membership.findOne({
      userId: user.userId,
      societyId: society._id,
    });

    if (existing?.status === "active") {
      await User.findByIdAndUpdate(user.userId, { activeSocietyId: society._id });
      return apiSuccess(
        {
          society: {
            _id: String(society._id),
            name: society.name,
            slug: society.slug,
            role: existing.role,
          },
          pendingApproval: false,
        },
        "Switched to that society.",
        200
      );
    }

    const existingRequest = await FlatMemberAssociation.findOne({
      societyId: society._id,
      userId: user.userId,
      status: { $in: ["pending", "approved"] },
    }).lean();

    if (existingRequest?.status === "pending") {
      return apiError("Your flat request is already pending society admin approval.", 409);
    }

    if (!existing) {
      await Membership.create({
        userId: user.userId,
        societyId: society._id,
        role: "resident",
        status: "invited",
      });
    } else {
      existing.status = "invited";
      await existing.save();
    }

    const association = await FlatMemberAssociation.create({
      societyId: society._id,
      flatId: flat._id,
      userId: user.userId,
      relationship,
      status: "pending",
      isPrimary: false,
    });

    return apiSuccess(
      {
        society: {
          _id: String(society._id),
          name: society.name,
          slug: society.slug,
          role: "resident",
        },
        pendingApproval: true,
        request: { _id: String(association._id), flatId: String(flat._id), status: association.status },
      },
      "Join request submitted. A society admin must approve your flat assignment.",
      200
    );
  } catch (error) {
    console.error("Join society error:", error);

    return apiError("Internal server error.", 500);
  }
}
