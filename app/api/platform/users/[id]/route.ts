import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { writeAuditLog } from "@/app/lib/audit";
import { getRequestId } from "@/app/lib/requestContext";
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
      `platform-user-update:${context.auth.userId}`,
      30,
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
      return apiError("You cannot modify your own account from here.", 403);
    }

    const body = await request.json().catch(() => null);
    const { name, email, phone, address, role, activeSocietyId } = body ?? {};

    const updateFields: Record<string, unknown> = {};

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2) {
        return apiError("Name must be at least 2 characters.", 400);
      }
      updateFields.name = name.trim();
    }

    if (email !== undefined) {
      if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return apiError("Invalid email address.", 400);
      }
      updateFields.email = email.toLowerCase().trim();
    }

    if (phone !== undefined) {
      if (typeof phone !== "string" || phone.trim().length < 5) {
        return apiError("Phone must be at least 5 characters.", 400);
      }
      updateFields.phone = phone.trim();
    }

    if (address !== undefined) {
      if (typeof address !== "string" || address.trim().length < 2) {
        return apiError("Address must be at least 2 characters.", 400);
      }
      updateFields.address = address.trim();
    }

    if (role !== undefined) {
      if (!["admin", "resident"].includes(role)) {
        return apiError("Role must be 'admin' or 'resident'.", 400);
      }
      updateFields.role = role;
    }

    if (activeSocietyId !== undefined) {
      if (activeSocietyId === null || activeSocietyId === "") {
        updateFields.activeSocietyId = null;
      } else if (typeof activeSocietyId === "string" && isValidObjectId(activeSocietyId)) {
        updateFields.activeSocietyId = new Types.ObjectId(activeSocietyId);
      } else {
        return apiError("Invalid active society ID.", 400);
      }
    }

    if (Object.keys(updateFields).length === 0) {
      return apiError("No valid fields to update.", 400);
    }

    const targetUser = await User.findById(id).select("name email role platformAdmin activeSocietyId").lean();

    if (!targetUser) {
      return apiError("User not found.", 404);
    }

    if (email && email.toLowerCase().trim() !== targetUser.email) {
      const existing = await User.findOne({ email: email.toLowerCase().trim() }).select("_id").lean();
      if (existing) {
        return apiError("Email is already in use by another account.", 409);
      }
    }

    const before = {
      name: targetUser.name,
      email: targetUser.email,
      phone: targetUser.phone,
      address: targetUser.address,
      role: targetUser.role,
      activeSocietyId: targetUser.activeSocietyId ? String(targetUser.activeSocietyId) : null,
    };

    const updated = await User.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { new: true, runValidators: true }
    ).select("name email phone address role platformAdmin activeSocietyId createdAt updatedAt").lean();

    if (!updated) {
      return apiError("User not found.", 404);
    }

    await writeAuditLog({
      societyId: "platform",
      actorId: context.auth.userId,
      action: "user.updated",
      entityType: "User",
      entityId: id,
      before,
      after: {
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        address: updated.address,
        role: updated.role,
        activeSocietyId: updated.activeSocietyId ? String(updated.activeSocietyId) : null,
      },
      requestId: getRequestId(request),
    });

    return apiSuccess(
      {
        user: {
          _id: String(updated._id),
          name: updated.name,
          email: updated.email,
          phone: updated.phone,
          address: updated.address ?? "",
          role: updated.role,
          platformAdmin: updated.platformAdmin ?? false,
          activeSocietyId: updated.activeSocietyId ? String(updated.activeSocietyId) : null,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        },
      },
      "User updated successfully.",
      200
    );
  } catch (error) {
    console.error("Platform user update error:", error);
    return apiError("Internal server error.", 500);
  }
}