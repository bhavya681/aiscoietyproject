import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requireSocietyRole } from "@/app/lib/society";
import { paginationSchema } from "@/app/lib/validation";
import AuditLog from "@/app/models/AuditLog";
import User from "@/app/models/User";

export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyRole(request, ["owner", "admin"]);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `audit:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many audit requests. Please try again later.", 429);
    }

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const filter: Record<string, unknown> = {
      societyId: context.societyId,
    };

    const action = request.nextUrl.searchParams.get("action");
    const entityType = request.nextUrl.searchParams.get("entityType");
    const actorId = request.nextUrl.searchParams.get("actorId");

    if (action) {
      filter.action = action;
    }

    if (entityType) {
      filter.entityType = entityType;
    }

    if (actorId) {
      if (!isValidObjectId(actorId)) {
        return apiError("Invalid actorId.", 400);
      }

      filter.actorId = actorId;
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [rows, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    const actorIds = [...new Set(rows.map((r) => String((r as Record<string, unknown>).actorId)).filter(Boolean))];
    const users = actorIds.length ? await User.find({ _id: { $in: actorIds } }).select("_id name email").lean() : [];
    const userMap = new Map((users as Array<Record<string, unknown>>).map((u) => [String(u._id), { name: String(u.name || ""), email: String(u.email || "") }]));

    const logs = rows.map((row) => {
      const record = row as Record<string, unknown>;
      const actor = userMap.get(String(record.actorId));
      return {
        _id: String(record._id),
        societyId: String(record.societyId),
        actorId: String(record.actorId),
        actorName: actor?.name || "",
        actorEmail: actor?.email || "",
        action: String(record.action),
        entityType: String(record.entityType),
        entityId: String(record.entityId),
        before: record.before ?? null,
        after: record.after ?? null,
        reason: String(record.reason ?? ""),
        requestId: String(record.requestId ?? ""),
        createdAt: record.createdAt ?? null,
      };
    });

    return apiSuccess(
      {
        logs,
        total,
        page: parsed.data.page,
        limit: parsed.data.limit,
      },
      "Audit logs retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Audit log error:", error);

    return apiError("Internal server error.", 500);
  }
}
