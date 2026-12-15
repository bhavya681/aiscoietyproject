import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

import { apiError } from "@/app/lib/apiResponse";
import {
  isValidObjectId,
  type AuthUser,
} from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { connectDB } from "@/app/lib/mongodb";
import Membership, {
  type MembershipRole,
  type MembershipStatus,
} from "@/app/models/Membership";
import Society from "@/app/models/Society";
import User from "@/app/models/User";
import type { SocietySummary } from "@/app/lib/types";

export const SOCIETY_PERMISSIONS = [
  "manage_members",
  "manage_role_applications",
  "manage_security",
  "view_security",
  "manage_billing",
  "prepare_financials",
  "approve_payments",
  "approve_financials",
  "view_financials",
  "audit_financials",
  "raise_audit_queries",
] as const;

export type SocietyPermission = (typeof SOCIETY_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<MembershipRole, readonly SocietyPermission[]> = {
  owner: SOCIETY_PERMISSIONS,
  admin: SOCIETY_PERMISSIONS,
  chairman: [
    "manage_members",
    "manage_role_applications",
    "manage_security",
    "view_security",
    "prepare_financials",
    "approve_payments",
    "approve_financials",
    "view_financials",
  ],
  secretary: ["manage_members", "manage_role_applications", "manage_security", "view_security", "prepare_financials", "view_financials"],
  treasurer: ["view_security", "prepare_financials", "approve_payments", "approve_financials", "view_financials"],
  accountant: ["view_security", "prepare_financials", "view_financials"],
  internal_auditor: ["view_security", "view_financials", "audit_financials", "raise_audit_queries"],
  external_auditor: ["view_financials", "audit_financials", "raise_audit_queries"],
  watchman: ["manage_security", "view_security"],
  resident: [],
};

export function hasSocietyPermission(
  role: MembershipRole,
  permission: SocietyPermission
): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Society helpers shared by every route that works inside a society.
 *
 * Authorization model
 * -----------------
 * A user's global `role` is not enough any more: a resident can belong to many
 * societies, and their permissions differ per society. Every society-scoped
 * handler therefore resolves a `SocietyContext` (active society + membership)
 * and checks the *membership* role.
 */

const INVITE_CODE_BYTES = 4;

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return slug || "society";
}

export function generateInviteCode(): string {
  return randomBytes(INVITE_CODE_BYTES).toString("hex").toUpperCase();
}

export async function uniqueSocietySlug(name: string): Promise<string> {
  const base = slugify(name);

  let candidate = base;
  let suffix = 1;

  while (await Society.exists({ slug: candidate })) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }

  return candidate;
}

export async function uniqueInviteCode(): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateInviteCode();

    if (!(await Society.exists({ inviteCode: code }))) {
      return code;
    }
  }

  throw new Error("Could not allocate a unique invite code.");
}

export function canManageSociety(role: MembershipRole): boolean {
  return ["owner", "admin", "chairman", "secretary"].includes(role);
}

export function canApprovePayments(role: MembershipRole): boolean {
  return hasSocietyPermission(role, "approve_payments");
}

export function canManageSecurity(role: MembershipRole): boolean {
  return hasSocietyPermission(role, "manage_security");
}

export function canApproveSocietyRole(approver: MembershipRole, requested: MembershipRole): boolean {
  if (approver === "owner" || approver === "admin") return true;
  if (approver === "chairman") return requested !== "chairman";
  if (approver === "secretary") return ["resident", "accountant", "watchman"].includes(requested);
  return false;
}

export type SocietyContext = {
  auth: AuthUser;
  account: {
    _id: string;
    name: string;
    email: string;
    role: string;
    activeFlatId: string | null;
  };
  society: {
    _id: string;
    name: string;
    slug: string;
    inviteCode: string;
    address: string;
    monthlyMaintenance: number;
  };
  membership: {
    _id: string;
    role: MembershipRole;
    status: MembershipStatus;
    flat: string;
  };
  societyId: string;
  membershipRole: MembershipRole;
};

export type SocietyContextResult =
  | { ok: true; context: SocietyContext }
  | { ok: false; status: number; message: string };

type AccountRow = {
  _id: unknown;
  name: string;
  email: string;
  role: string;
  activeSocietyId?: unknown;
  activeFlatId?: unknown;
};

type SocietyRow = {
  _id: unknown;
  name: string;
  slug: string;
  inviteCode: string;
  address?: string;
  monthlyMaintenance?: number;
};

type MembershipRow = {
  _id: unknown;
  societyId?: unknown;
  role: MembershipRole;
  status?: MembershipStatus;
  flat?: string;
  createdAt?: unknown;
};

/**
 * Resolves the signed-in user's active society and their role in it.
 *
 * Returns a typed failure instead of throwing so callers can map it to the
 * right HTTP status (401 unauthenticated, 409 no society, 404 stale pointer).
 */
export async function getSocietyContext(
  request: NextRequest
): Promise<SocietyContextResult> {
  const auth = await getCurrentAuthenticatedUser(request);

  if (!auth) {
    return { ok: false, status: 401, message: "Authentication required." };
  }

  if (!isValidObjectId(auth.userId)) {
    return { ok: false, status: 404, message: "Account not found." };
  }

  await connectDB();

  const account = (await User.findById(auth.userId)
    .select("_id name email role activeSocietyId activeFlatId")
    .lean()) as unknown as AccountRow | null;

  if (!account) {
    return { ok: false, status: 404, message: "Account not found." };
  }

  let activeId =
    typeof account.activeSocietyId === "string"
      ? account.activeSocietyId
      : account.activeSocietyId
        ? String(account.activeSocietyId)
        : null;

  let membership: MembershipRow | null = null;

  if (activeId && isValidObjectId(activeId)) {
    membership = (await Membership.findOne({
      userId: auth.userId,
      societyId: activeId,
    })
      .select("_id societyId role flat status createdAt")
      .lean()) as unknown as MembershipRow | null;
  }

  // Repair legacy accounts whose active society was never set or points to a
  // deleted/removed membership. Prefer an admin membership so an administrator
  // does not silently land in resident mode after login.
  if (!membership || !activeId || !isValidObjectId(activeId)) {
    const memberships = (await Membership.find({
      userId: auth.userId,
      status: "active",
    })
      .select("_id societyId role flat status createdAt")
      .sort({ createdAt: 1 })
      .lean()) as unknown as MembershipRow[];
    const preferred =
      memberships.find((row) => row.role === "owner" || row.role === "admin") ??
      memberships[0] ??
      null;

    if (preferred?.societyId) {
      activeId = String(preferred.societyId);
      membership = preferred;
    }
  }

  if (!activeId || !isValidObjectId(activeId) || !membership) {
    return {
      ok: false,
      status: 409,
      message: "Create or join a society before using this feature.",
    };
  }

  const society = (await Society.findById(activeId)
    .select("_id name slug inviteCode address monthlyMaintenance")
    .lean()) as unknown as SocietyRow | null;

  if (!society || !membership) {
    return {
      ok: false,
      status: 404,
      message: "The active society could not be found.",
    };
  }

  if (membership.status && membership.status !== "active") {
    return {
      ok: false,
      status: 403,
      message: "Your membership is not active in this society.",
    };
  }

  if (String(account.activeSocietyId ?? "") !== activeId) {
    await User.findByIdAndUpdate(auth.userId, { activeSocietyId: activeId });
  }

  return {
    ok: true,
    context: {
      auth,
      account: {
        _id: String(account._id),
        name: account.name,
        email: account.email,
        role: account.role,
        activeFlatId: account.activeFlatId ? String(account.activeFlatId) : null,
      },
      society: {
        _id: String(society._id),
        name: society.name,
        slug: society.slug,
        inviteCode: society.inviteCode,
        address: society.address ?? "",
        monthlyMaintenance: society.monthlyMaintenance ?? 0,
      },
      membership: {
        _id: String(membership._id),
        role: membership.role,
        status: membership.status ?? "active",
        flat: membership.flat ?? "",
      },
      societyId: String(society._id),
      membershipRole: membership.role,
    },
  };
}

/**
 * Society-scoped admin gate.
 *
 * Owners and admins of the *active* society may manage it. A platform admin who
 * is only a resident in this society is rejected, which is the point.
 */
export async function requireSocietyAdmin(request: NextRequest): Promise<
  | { ok: true; context: SocietyContext }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const result = await getSocietyContext(request);

  if (!result.ok) {
    return {
      ok: false,
      response: apiError(result.message, result.status),
    };
  }

  if (!canManageSociety(result.context.membershipRole)) {
    return {
      ok: false,
      response: apiError("Committee management access required.", 403),
    };
  }

  return result;
}

export async function requireSocietyRole(
  request: NextRequest,
  roles: readonly MembershipRole[]
): Promise<
  | { ok: true; context: SocietyContext }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const result = await getSocietyContext(request);

  if (!result.ok) {
    return {
      ok: false,
      response: apiError(result.message, result.status),
    };
  }

  if (!roles.includes(result.context.membershipRole)) {
    return {
      ok: false,
      response: apiError("You do not have access to this resource.", 403),
    };
  }

  return result;
}

export async function requireSocietyPermission(
  request: NextRequest,
  permission: SocietyPermission
): Promise<
  | { ok: true; context: SocietyContext }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const result = await getSocietyContext(request);

  if (!result.ok) {
    return { ok: false, response: apiError(result.message, result.status) };
  }

  if (!hasSocietyPermission(result.context.membershipRole, permission)) {
    return { ok: false, response: apiError("You do not have access to this resource.", 403) };
  }

  return result;
}

type PopulatedMembership = {
  _id: unknown;
  role: MembershipRole;
  status?: MembershipStatus;
  flat?: string;
  societyId:
    | { _id: unknown; name: string; slug: string }
    | null;
};

/**
 * Every society a user belongs to, with their role in each.
 *
 * Used by the profile endpoint so the client can render a society switcher
 * without a second round trip.
 */
export async function getSocietySummaries(
  userId: string
): Promise<SocietySummary[]> {
  const memberships = (await Membership.find({ userId })
    .populate("societyId", "name slug")
    .lean()) as unknown as PopulatedMembership[];

  return memberships.flatMap((membership) => {
    const society = membership.societyId;

    if (!society) {
      return [];
    }

    return [
      {
        _id: String(society._id),
        name: society.name,
        slug: society.slug,
        role: membership.role,
        flat: membership.flat ?? "",
        status: membership.status ?? "active",
      },
    ];
  });
}
