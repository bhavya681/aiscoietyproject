import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { Types } from "mongoose";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

interface UserFilter {
  $or?: Array<{ name: { $regex: string; $options: string } } | { email: { $regex: string; $options: string } }>;
  role?: string;
  platformAdmin?: boolean;
  createdAt?: { $gte?: Date; $lte?: Date };
}

interface PopulatedSociety {
  _id: string;
  name: string;
  slug: string;
}

interface PopulatedMembership {
  _id: string;
  userId: string;
  societyId: PopulatedSociety | string;
  role: string;
  flat: string | null;
  status: string;
  createdAt: Date;
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-users:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const search = request.nextUrl.searchParams.get("search")?.trim();
    const role = request.nextUrl.searchParams.get("role");
    const platformAdmin = request.nextUrl.searchParams.get("platformAdmin");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");

    const filter: UserFilter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }
    if (role) filter.role = role;
    if (platformAdmin === "true") filter.platformAdmin = true;
    if (platformAdmin === "false") filter.platformAdmin = false;
    if (fromDate || toDate) {
      filter.createdAt = {};
      if (fromDate) filter.createdAt.$gte = new Date(fromDate);
      if (toDate) filter.createdAt.$lte = new Date(toDate);
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [users, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .select("name email phone address role platformAdmin activeSocietyId createdAt")
        .lean(),
      User.countDocuments(filter),
    ]);

    const userIds = users.map(u => u._id);
    const memberships = await Membership.find({ userId: { $in: userIds } })
      .populate<{ societyId: PopulatedSociety }>("societyId", "name slug")
      .lean<PopulatedMembership[]>();

    const membershipsByUser = new Map<string, Array<{
      _id: string;
      societyId: string;
      societyName: string;
      societySlug: string;
      role: string;
      flat: string;
      status: string;
    }>>();

    for (const m of memberships) {
      const userId = String(m.userId);
      const society = m.societyId as PopulatedSociety | string;
      const societyName = typeof society === "object" && society !== null ? society.name : "Unknown";
      const societySlug = typeof society === "object" && society !== null ? society.slug : "unknown";
      if (!membershipsByUser.has(userId)) membershipsByUser.set(userId, []);
      membershipsByUser.get(userId)!.push({
        _id: String(m._id),
        societyId: String(m.societyId),
        societyName,
        societySlug,
        role: m.role,
        flat: m.flat ?? "",
        status: m.status ?? "active",
      });
    }

    const serializedUsers = users.map((user) => {
      const memberships = membershipsByUser.get(String(user._id)) || [];
      const activeSociety = memberships.find(m => String(m.societyId) === String(user.activeSocietyId));
      const ownedSocieties = memberships.filter(m => m.role === "owner");
      const adminSocieties = memberships.filter(m => m.role === "admin");

      return {
        _id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone,
        address: user.address ?? "",
        role: user.role,
        platformAdmin: user.platformAdmin ?? false,
        activeSocietyId: user.activeSocietyId ? String(user.activeSocietyId) : null,
        activeSociety: activeSociety ? { _id: activeSociety.societyId, name: activeSociety.societyName, slug: activeSociety.societySlug, role: activeSociety.role } : null,
        societies: memberships.map(m => ({
          _id: m.societyId,
          name: m.societyName,
          slug: m.societySlug,
          role: m.role,
          flat: m.flat,
          status: m.status,
        })),
        ownedSocieties: ownedSocieties.map(m => ({ _id: m.societyId, name: m.societyName, slug: m.societySlug })),
        adminSocieties: adminSocieties.map(m => ({ _id: m.societyId, name: m.societyName, slug: m.societySlug })),
        createdAt: user.createdAt,
      };
    });

    return apiSuccess(
      {
        users: serializedUsers,
        total,
        page: parsed.data.page,
        limit: parsed.data.limit,
      },
      "Users retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform users error:", error);
    return apiError("Internal server error.", 500);
  }
}