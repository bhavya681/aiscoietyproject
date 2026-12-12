import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { Types } from "mongoose";
import AuditLog from "@/app/models/AuditLog";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

interface AuditFilter {
  societyId?: Types.ObjectId;
  action?: string;
  entityType?: string;
  actorId?: Types.ObjectId;
  entityId?: string;
  createdAt?: { $gte?: Date; $lte?: Date };
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-audit:${context.auth.userId}`,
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

    const societyId = request.nextUrl.searchParams.get("society");
    const action = request.nextUrl.searchParams.get("action");
    const entityType = request.nextUrl.searchParams.get("entityType");
    const actorId = request.nextUrl.searchParams.get("actor");
    const entityId = request.nextUrl.searchParams.get("entityId");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");

    const filter: AuditFilter = {};
    if (societyId && isValidObjectId(societyId)) filter.societyId = new Types.ObjectId(societyId);
    if (action) filter.action = action;
    if (entityType) filter.entityType = entityType;
    if (actorId && isValidObjectId(actorId)) filter.actorId = new Types.ObjectId(actorId);
    if (entityId) filter.entityId = entityId;
    if (fromDate || toDate) {
      filter.createdAt = {};
      if (fromDate) filter.createdAt.$gte = new Date(fromDate);
      if (toDate) filter.createdAt.$lte = new Date(toDate);
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [logs, total, actions, entityTypes, topActors] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      AuditLog.countDocuments(filter),
      AuditLog.distinct("action", filter),
      AuditLog.distinct("entityType", filter),
      AuditLog.aggregate([
        { $match: filter },
        { $group: { _id: "$actorId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const societyIds = [...new Set(
      logs
        .map((l) => (l.societyId ? String(l.societyId) : ""))
        .filter((id) => isValidObjectId(id))
    )];
    const actorIds = [...new Set(
      logs
        .map((l) => (l.actorId ? String(l.actorId) : ""))
        .filter((id) => isValidObjectId(id))
    )];

    const [societies, actors] = await Promise.all([
      Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
      User.find({ _id: { $in: actorIds } }).select("_id name email").lean(),
    ]);

    const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
    const actorMap = new Map(actors.map(u => [String(u._id), { name: u.name, email: u.email }]));

    const serializedLogs = logs.map((log) => ({
      _id: String(log._id),
      society: societyMap.get(String(log.societyId)) || { name: "Unknown", slug: "unknown" },
      actor: actorMap.get(String(log.actorId)) || { name: "Unknown", email: "unknown" },
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      before: log.before,
      after: log.after,
      reason: log.reason ?? "",
      requestId: log.requestId ?? "",
      createdAt: log.createdAt,
    }));

    const actorStats = topActors.map(a => ({
      actor: actorMap.get(String(a._id)) || { name: "Unknown", email: "unknown" },
      count: a.count,
    }));

    return apiSuccess(
      {
        logs: {
          list: serializedLogs,
          total,
          page: parsed.data.page,
          limit: parsed.data.limit,
        },
        filters: {
          actions,
          entityTypes,
          topActors: actorStats,
        },
      },
      "Audit logs retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform audit error:", error);
    return apiError("Internal server error.", 500);
  }
}
