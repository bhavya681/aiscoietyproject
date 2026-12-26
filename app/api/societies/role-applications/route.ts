import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { getSocietyContext, requireSocietyPermission } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import RoleApplication, { ROLE_APPLICATION_ROLES } from "@/app/models/RoleApplication";
import { notifySocietyAdminsBestEffort } from "@/app/lib/notifications";
import { ROLE_APPLICATION_CATALOG } from "@/app/lib/roleApplicationCatalog";

function serialize(row: Record<string, unknown>) {
  const applicant = row.applicantId && typeof row.applicantId === "object" ? row.applicantId as { _id: unknown; name?: string; email?: string; phone?: string } : null;
  const society = row.societyId && typeof row.societyId === "object" ? row.societyId as { _id: unknown; name?: string } : null;
  return {
    _id: String(row._id),
    applicantId: String(applicant?._id ?? row.applicantId),
    applicant: applicant ? {
      _id: String(applicant._id), name: applicant.name ?? "", email: applicant.email ?? "", phone: applicant.phone ?? "",
    } : undefined,
    societyId: String(society?._id ?? row.societyId),
    society: society ? { _id: String(society._id), name: society.name } : undefined,
    membershipId: row.membershipId ? String(row.membershipId) : null,
    requestedRole: row.requestedRole, applicationType: row.applicationType, reason: row.reason ?? "", contact: row.contact ?? "",
    flatId: row.flatId ? String(row.flatId) : null, relationship: row.relationship ?? "", details: row.details ?? {},
    status: row.status, supportingDocuments: row.supportingDocuments ?? [], reviewedBy: row.reviewedBy ? String(row.reviewedBy) : null,
    reviewedAt: row.reviewedAt ?? null, reviewReason: row.reviewReason ?? "", history: row.history ?? [], createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getCurrentAuthenticatedUser(request);
    if (!auth || !isValidObjectId(auth.userId)) return apiError("Authentication required.", 401);
    await connectDB();
    const mine = request.nextUrl.searchParams.get("mine") === "1";
    const options = request.nextUrl.searchParams.get("options") === "1";
    if (mine) {
      const rows = await RoleApplication.find({ applicantId: auth.userId }).populate("societyId", "name").sort({ createdAt: -1 }).lean();
      return apiSuccess({ applications: rows.map((row) => serialize(row as unknown as Record<string, unknown>)) }, "Applications fetched.", 200);
    }
    if (options) {
      const context = await getSocietyContext(request);
      if (!context.ok) return apiError(context.message, context.status);

      const assignments = await Membership.find({
        societyId: context.context.societyId,
        status: "active",
        role: { $in: ROLE_APPLICATION_CATALOG.map((item) => item.role) },
      }).select("role userId").lean();
      const assignedRoles = new Set(assignments.map((item) => String(item.role)));
      const pending = await RoleApplication.find({
        applicantId: auth.userId,
        societyId: context.context.societyId,
        status: { $in: ["pending", "under_review"] },
      }).select("requestedRole").lean();
      const pendingRoles = new Set(pending.map((item) => String(item.requestedRole)));

      return apiSuccess({
        society: { _id: context.context.societyId, name: context.context.society.name },
        currentRole: context.context.membershipRole,
        roles: ROLE_APPLICATION_CATALOG.map((item) => ({
          ...item,
          open: item.role !== context.context.membershipRole && !assignedRoles.has(item.role) && !pendingRoles.has(item.role),
          pending: pendingRoles.has(item.role),
        })),
      }, "Available roles fetched.", 200);
    }
    const gate = await requireSocietyPermission(request, "manage_role_applications");
    if (!gate.ok) return gate.response;
    const status = request.nextUrl.searchParams.get("status");
    const role = request.nextUrl.searchParams.get("role");
    const filter: Record<string, unknown> = { societyId: gate.context.societyId };
    if (status) filter.status = status;
    if (role) filter.requestedRole = role;
    const rows = await RoleApplication.find(filter).populate("applicantId", "name email phone").sort({ createdAt: -1 }).lean();
    return apiSuccess({ applications: rows.map((row) => serialize(row as unknown as Record<string, unknown>)) }, "Applications fetched.", 200);
  } catch (error) {
    console.error("Role applications list error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getCurrentAuthenticatedUser(request);
    if (!auth || !isValidObjectId(auth.userId)) return apiError("Authentication required.", 401);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return apiError("Application details are required.", 400);
    if (body.inviteCode !== undefined && typeof body.inviteCode !== "string") {
      return apiError("Invite code must be a string when provided.", 400);
    }
    const requestedRole = typeof body.requestedRole === "string" ? body.requestedRole : "";
    if (!(ROLE_APPLICATION_ROLES as readonly string[]).includes(requestedRole)) return apiError("Select a valid joining type or society role.", 400);
    await connectDB();
    const inviteCode = typeof body.inviteCode === "string" ? body.inviteCode.trim().toUpperCase() : "";
    let society: { _id: unknown; name: string } | null = null;
    let existing = null;

    if (inviteCode) {
      society = await Society.findOne({ inviteCode }).select("_id name").lean();
      if (!society) return apiError("No society matches that invite code.", 404);
      existing = await Membership.findOne({ userId: auth.userId, societyId: society._id });
    } else {
      const context = await getSocietyContext(request);
      if (!context.ok) return apiError(context.message, context.status);
      if (requestedRole === "resident") return apiError("An invite code is required to join a society.", 400);
      society = { _id: context.context.societyId, name: context.context.society.name };
      existing = await Membership.findOne({ userId: auth.userId, societyId: society._id });
      if (!existing || existing.status !== "active") return apiError("Join the society as a resident before requesting a committee role.", 409);
    }

    if (existing?.status === "active" && requestedRole === "resident") return apiError("You are already an active member of this society.", 409);
    if (requestedRole !== "resident" && existing?.status !== "active") return apiError("You must be an active society member before requesting this role.", 409);
    if (requestedRole !== "resident" && existing?.role === requestedRole) return apiError("You already have this role in the active society.", 409);
    if (requestedRole !== "resident") {
      const assigned = await Membership.exists({ societyId: society._id, role: requestedRole, status: "active", userId: { $ne: auth.userId } });
      if (assigned) return apiError("This role is not currently open for applications.", 409);
    }
    const duplicate = await RoleApplication.findOne({ applicantId: auth.userId, societyId: society._id, requestedRole, status: { $in: ["pending", "under_review"] } }).lean();
    if (duplicate) return apiError("An application for this role is already pending.", 409);
    const membership = existing ?? await Membership.create({ userId: auth.userId, societyId: society._id, role: "resident", status: "invited" });
    const application = await RoleApplication.create({
      applicantId: auth.userId, societyId: society._id, membershipId: membership._id,
      requestedRole, applicationType: requestedRole === "resident" ? "resident" : "role",
      reason: typeof body.reason === "string" ? body.reason.trim().slice(0, 2000) : "",
      contact: typeof body.contact === "string" ? body.contact.trim().slice(0, 120) : "",
      flatId: typeof body.flatId === "string" && isValidObjectId(body.flatId) ? body.flatId : null,
      relationship: typeof body.relationship === "string" ? body.relationship : "",
      details: typeof body.details === "object" && body.details ? body.details : {},
      supportingDocuments: Array.isArray(body.supportingDocuments) ? body.supportingDocuments.filter((item): item is string => typeof item === "string").slice(0, 10) : [],
      history: [{ status: "pending", actorId: auth.userId }],
    });
    await notifySocietyAdminsBestEffort({ societyId: String(society._id), excludeUserId: auth.userId, type: "role_application.submitted", title: "New role application", message: `A ${requestedRole.replaceAll("_", " ")} application is awaiting review.`, metadata: { applicationId: String(application._id), link: "/role-requests" }, idempotencyKeyFor: (id) => `role-application:${application._id}:${id}` });
    return apiSuccess({ application: serialize(application.toObject() as unknown as Record<string, unknown>) }, "Application submitted for approval.", 201);
  } catch (error) {
    console.error("Role application create error:", error);
    return apiError("Internal server error.", 500);
  }
}
