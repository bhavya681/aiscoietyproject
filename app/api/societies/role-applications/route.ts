import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { requireSocietyPermission } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import Membership from "@/app/models/Membership";
import Society from "@/app/models/Society";
import RoleApplication, { ROLE_APPLICATION_ROLES } from "@/app/models/RoleApplication";
import { notifySocietyAdminsBestEffort } from "@/app/lib/notifications";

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
    if (mine) {
      const rows = await RoleApplication.find({ applicantId: auth.userId }).populate("societyId", "name").sort({ createdAt: -1 }).lean();
      return apiSuccess({ applications: rows.map((row) => serialize(row as unknown as Record<string, unknown>)) }, "Applications fetched.", 200);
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
    if (!body || typeof body.inviteCode !== "string") return apiError("A society invite code is required.", 400);
    const requestedRole = typeof body.requestedRole === "string" ? body.requestedRole : "";
    if (!(ROLE_APPLICATION_ROLES as readonly string[]).includes(requestedRole)) return apiError("Select a valid joining type or society role.", 400);
    if (requestedRole !== "resident" && typeof body.reason !== "string") return apiError("Add a reason for requesting this role.", 400);
    await connectDB();
    const society = await Society.findOne({ inviteCode: body.inviteCode.trim().toUpperCase() }).select("_id name").lean();
    if (!society) return apiError("No society matches that invite code.", 404);
    const existing = await Membership.findOne({ userId: auth.userId, societyId: society._id });
    if (existing?.status === "active" && requestedRole === "resident") return apiError("You are already an active member of this society.", 409);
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
    await notifySocietyAdminsBestEffort({ societyId: String(society._id), excludeUserId: auth.userId, type: "role_application.submitted", title: "New society application", message: `A ${requestedRole.replace("_", " ")} application is awaiting review.`, metadata: { applicationId: String(application._id), link: "/role-applications" }, idempotencyKeyFor: (id) => `role-application:${application._id}:${id}` });
    return apiSuccess({ application: serialize(application.toObject() as unknown as Record<string, unknown>) }, "Application submitted for approval.", 201);
  } catch (error) {
    console.error("Role application create error:", error);
    return apiError("Internal server error.", 500);
  }
}
