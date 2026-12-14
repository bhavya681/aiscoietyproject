import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { writeAuditLog } from "@/app/lib/audit";
import { getSecurityAdminContext, validId } from "@/app/lib/security";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import Membership from "@/app/models/Membership";
import WatchmanAssignment from "@/app/models/WatchmanAssignment";

function serialize(row: Record<string, unknown>) {
  const user = row.userId as Record<string, unknown> | null;
  return {
    _id: String(row._id),
    userId: user?._id ? String(user._id) : String(row.userId),
    name: String(user?.name ?? "Unknown Watchman"),
    email: String(user?.email ?? ""),
    phone: String(row.phone ?? user?.phone ?? ""),
    employeeId: String(row.employeeId ?? ""),
    shiftName: String(row.shiftName ?? ""),
    shiftStart: String(row.shiftStart ?? ""),
    shiftEnd: String(row.shiftEnd ?? ""),
    patrolArea: String(row.patrolArea ?? ""),
    active: Boolean(row.active),
    createdAt: row.createdAt,
  };
}

export async function GET(request: NextRequest) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;

    const rows = await WatchmanAssignment.find({ societyId: gate.context.societyId })
      .populate("userId", "name email phone")
      .sort({ active: -1, createdAt: -1 })
      .lean();

    return apiSuccess({ assignments: rows.map((row) => serialize(row as Record<string, unknown>)) }, "Watchmen fetched.", 200);
  } catch (error) {
    console.error("List Watchmen error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await getSecurityAdminContext(request);
    if (!gate.ok) return gate.response;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || !validId(body.userId)) return apiError("A valid existing user is required.", 400);

    const membership = await Membership.findOne({
      societyId: gate.context.societyId,
      userId: body.userId,
      status: "active",
    });
    if (!membership) return apiError("The user must be an active member of this society first.", 404);
    if (!["resident", "watchman"].includes(membership.role)) {
      return apiError("An owner or administrator cannot be reassigned as a Watchman.", 409);
    }

    const existing = await WatchmanAssignment.findOne({ societyId: gate.context.societyId, userId: body.userId });
    if (existing?.active) return apiError("That user is already an active Watchman.", 409);

    membership.role = "watchman";
    await membership.save();

    const assignment = existing ?? new WatchmanAssignment({ societyId: gate.context.societyId, userId: body.userId });
    assignment.employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
    assignment.phone = typeof body.phone === "string" ? body.phone.trim() : "";
    assignment.shiftName = typeof body.shiftName === "string" ? body.shiftName.trim() : "";
    assignment.shiftStart = typeof body.shiftStart === "string" ? body.shiftStart.trim() : "";
    assignment.shiftEnd = typeof body.shiftEnd === "string" ? body.shiftEnd.trim() : "";
    assignment.patrolArea = typeof body.patrolArea === "string" ? body.patrolArea.trim() : "";
    assignment.active = true;
    assignment.assignedBy = gate.context.auth.userId as never;
    assignment.deactivatedAt = null;
    assignment.deactivatedBy = null;
    await assignment.save();

    await writeAuditLog({
      societyId: gate.context.societyId,
      actorId: gate.context.auth.userId,
      action: "watchman.assigned",
      entityType: "WatchmanAssignment",
      entityId: String(assignment._id),
      after: assignment.toObject(),
    });
    await notifyUserBestEffort({
      userId: String(body.userId),
      societyId: gate.context.societyId,
      type: "watchman.assigned",
      title: "Watchman access enabled",
      message: `You are assigned as a Watchman for ${gate.context.society.name}.`,
      metadata: { link: "/watchman" },
      idempotencyKey: `watchman-assigned:${assignment._id}:${assignment.updatedAt?.getTime() ?? Date.now()}`,
    }).catch(() => undefined);

    return apiSuccess({ assignment: serialize((await WatchmanAssignment.findById(assignment._id).populate("userId", "name email phone").lean()) as Record<string, unknown>) }, "Watchman assigned.", 201);
  } catch (error) {
    console.error("Assign Watchman error:", error);
    return apiError("Internal server error.", 500);
  }
}
