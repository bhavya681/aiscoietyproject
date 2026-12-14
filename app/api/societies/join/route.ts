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
import { notifySocietyAdminsBestEffort } from "@/app/lib/notifications";
import { flatAssociationRequestLink } from "@/app/lib/notificationLinks";
import { checkRateLimit, getClientIp } from "@/app/lib/rateLimit";
import RoleApplication from "@/app/models/RoleApplication";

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

    const {
      inviteCode,
      flatId,
      buildingName,
      wingName,
      flatNumber,
      relationship,
    } = body as Record<string, unknown>;

    if (typeof inviteCode !== "string" || !inviteCode.trim()) {
      return apiError("An invite code is required.", 400);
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

    let flat;

    if (typeof flatId === "string" && isValidObjectId(flatId)) {
      flat = await Flat.findOne({
        _id: flatId,
        societyId: society._id,
        active: true,
      }).lean();

      if (!flat) return apiError("That flat is not available in this society.", 404);
    } else {
      if (
        typeof buildingName !== "string" ||
        !buildingName.trim() ||
        typeof wingName !== "string" ||
        !wingName.trim() ||
        typeof flatNumber !== "string" ||
        !flatNumber.trim()
      ) {
        return apiError("Enter your building, wing, and flat/room number.", 400);
      }

      const normalizedBuildingName = buildingName.trim();
      const normalizedWingName = wingName.trim();
      const normalizedFlatNumber = flatNumber.trim();

      if (normalizedBuildingName.length > 120) {
        return apiError("Building name is too long.", 400);
      }
      if (normalizedWingName.length > 80) {
        return apiError("Wing name is too long.", 400);
      }
      if (normalizedFlatNumber.length > 40) {
        return apiError("Flat/room number is too long.", 400);
      }

      const building = await Building.findOneAndUpdate(
        { societyId: society._id, name: normalizedBuildingName },
        {
          $setOnInsert: {
            societyId: society._id,
            name: normalizedBuildingName,
            active: true,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();

      const wing = await Wing.findOneAndUpdate(
        { societyId: society._id, buildingId: building._id, name: normalizedWingName },
        {
          $setOnInsert: {
            societyId: society._id,
            buildingId: building._id,
            name: normalizedWingName,
            active: true,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();

      flat = await Flat.findOneAndUpdate(
        { societyId: society._id, wingId: wing._id, number: normalizedFlatNumber },
        {
          $setOnInsert: {
            societyId: society._id,
            buildingId: building._id,
            wingId: wing._id,
            number: normalizedFlatNumber,
            bhkType: "Not specified",
            status: "pending_approval",
            active: true,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();

      if (flat.status === "vacant") {
        await Flat.updateOne(
          { _id: flat._id, societyId: society._id },
          { $set: { status: "pending_approval" } },
        );
      }
    }

    const existing = await Membership.findOne({
      userId: user.userId,
      societyId: society._id,
    });

    const existingRequest = await FlatMemberAssociation.findOne({
      societyId: society._id,
      userId: user.userId,
      flatId: flat._id,
      status: { $in: ["pending", "approved"] },
    }).lean();

    if (existingRequest?.status === "pending") {
      return apiError("Your flat request is already pending society admin approval.", 409);
    }

    if (existingRequest?.status === "approved") {
      await User.findByIdAndUpdate(user.userId, { activeSocietyId: society._id });
      return apiSuccess(
        {
          society: {
            _id: String(society._id),
            name: society.name,
            slug: society.slug,
            role: existing?.role ?? "resident",
          },
          pendingApproval: false,
        },
        "You are already approved for that flat.",
        200
      );
    }

    if (!existing) {
      await Membership.create({
        userId: user.userId,
        societyId: society._id,
        role: "resident",
        status: "invited",
      });
    } else if (existing.status !== "active") {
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

    // Keep resident joining visible in the same application queue as role
    // applications while retaining the existing flat-association workflow.
    const residentApplication = await RoleApplication.findOne({ applicantId: user.userId, societyId: society._id, requestedRole: "resident", status: { $in: ["pending", "under_review"] } });
    if (residentApplication) {
      residentApplication.flatId = flat._id;
      residentApplication.relationship = relationship;
      await residentApplication.save();
    } else {
      await RoleApplication.create({
        applicantId: user.userId,
        societyId: society._id,
        membershipId: existing?._id ?? (await Membership.findOne({ userId: user.userId, societyId: society._id }).select("_id").lean())?._id,
        requestedRole: "resident",
        applicationType: "resident",
        flatId: flat._id,
        relationship,
        history: [{ status: "pending", actorId: user.userId }],
      });
    }

    // Alert every society owner/admin; clicking the notification opens the
    // approval queue with this request highlighted.
    const [requester, flatBuilding, flatWing] = await Promise.all([
      User.findById(user.userId).select("name").lean(),
      Building.findById(flat.buildingId).select("name").lean(),
      Wing.findById(flat.wingId).select("name").lean(),
    ]);
    const address = [flatBuilding?.name, flatWing?.name, flat.number ? `Flat ${flat.number}` : null]
      .filter(Boolean)
      .join(" · ");
    await notifySocietyAdminsBestEffort({
      societyId: String(society._id),
      excludeUserId: user.userId,
      type: "flat_association.requested",
      title: "New flat assignment request",
      message: `${requester?.name ?? "A resident"} requested ${address || "a flat"} (${relationship.replace("_", " ")}). Tap to approve or reject.`,
      metadata: {
        associationId: String(association._id),
        flatId: String(flat._id),
        link: flatAssociationRequestLink(String(association._id)),
      },
      idempotencyKeyFor: (adminUserId) => `flat-request:${association._id}:${adminUserId}`,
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
