import type { NextRequest } from "next/server";

import { apiError } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { requireSocietyPermission } from "@/app/lib/society";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";

/**
 * Month cutoff: records older than 12 months can only be modified by a
 * platform (main) admin. A society admin may modify records within 12 months
 * of their due date, but only inside their own society.
 */
export const MONTH_CUTOFF_MONTHS = 12;

export type AdminScope = "platform" | "society";

/**
 * Resolves the caller's admin scope.
 *
 * - Platform admin -> scope "platform", can act on any society.
 * - Society admin (owner/admin of active society) -> scope "society", limited
 *   to context.societyId.
 * - Otherwise -> 403.
 */
export async function resolveAdminScope(
  request: NextRequest,
  options: { preferPlatform?: boolean } = {}
): Promise<
  | { ok: true; scope: AdminScope; societyId: string | null; platformAdmin: boolean; actorId: string }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  if (options.preferPlatform) {
    const platform = await requirePlatformAdmin(request);

    if (platform.ok) {
      return {
        ok: true,
        scope: "platform",
        societyId: null,
        platformAdmin: true,
        actorId: platform.context.auth.userId,
      };
    }
  }

  const society = await requireSocietyPermission(request, "prepare_financials");

  if (society.ok) {
    return {
      ok: true,
      scope: "society",
      societyId: society.context.societyId,
      platformAdmin: false,
        actorId: society.context.auth.userId,
    };
  }

  if (!options.preferPlatform) {
    const platform = await requirePlatformAdmin(request);

    if (platform.ok) {
      return {
        ok: true,
        scope: "platform",
        societyId: null,
        platformAdmin: true,
        actorId: platform.context.auth.userId,
      };
    }
  }

  return {
    ok: false,
    response: apiError(
      "Platform admin or society admin access required.",
      403
    ),
  };
}

/**
 * Checks whether a record (by dueDate) falls within the 12-month modification
 * window. Returns true when the record is recent enough for a society admin to
 * edit; false when it is older than 12 months and requires platform admin.
 */
export function isWithinMonthWindow(dueDate: Date | string | null | undefined): boolean {
  if (!dueDate) {
    return false;
  }

  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) {
    return false;
  }

  const now = new Date();
  const cutoff = new Date(
    now.getFullYear(),
    now.getMonth() - MONTH_CUTOFF_MONTHS,
    now.getDate()
  );

  return due >= cutoff;
}

/**
 * Authorizes a modification on a Bill or Maintenance record.
 *
 * Rules:
 * 1. Platform admin -> always allowed (any society).
 * 2. Society admin -> allowed only if:
 *    - the record belongs to their society, AND
 *    - the record's dueDate is within 12 months.
 * 3. Record older than 12 months -> platform admin only.
 */
export async function authorizeRecordModification(
  request: NextRequest,
  {
    recordSocietyId,
    dueDate,
  }: {
    recordSocietyId: string;
    dueDate: Date | string | null | undefined;
  }
): Promise<{
  ok: true;
  scope: AdminScope;
} | { ok: false; response: ReturnType<typeof apiError> }> {
  const scope = await resolveAdminScope(request, { preferPlatform: true });

  if (!scope.ok) {
    return { ok: false, response: scope.response };
  }

  // Platform admin can modify any record in any society.
  if (scope.scope === "platform") {
    return { ok: true, scope: "platform" };
  }

  // Society admin: must own the society.
  if (!scope.societyId || scope.societyId !== recordSocietyId) {
    return {
      ok: false,
      response: apiError(
        "You can only modify records in your own society.",
        403
      ),
    };
  }

  // Society admin: must be within the 12-month window.
  if (!isWithinMonthWindow(dueDate)) {
    return {
      ok: false,
      response: apiError(
        "This record is older than 12 months. Only a platform (main) admin can modify it.",
        403
      ),
    };
  }

  return { ok: true, scope: "society" };
}

/**
 * Fetches a bill and verifies the caller may modify it under the month rule.
 */
export async function authorizeBillModification(
  request: NextRequest,
  billId: string
): Promise<{
  ok: true;
  bill: { _id: string; societyId: string; dueDate: Date };
  scope: AdminScope;
} | { ok: false; response: ReturnType<typeof apiError> }> {
  if (!isValidObjectId(billId)) {
    return {
      ok: false,
      response: apiError("Invalid bill id.", 400),
    };
  }

  const bill = await Bill.findById(billId)
    .select("_id societyId dueDate")
    .lean();

  if (!bill) {
    return {
      ok: false,
      response: apiError("Bill not found.", 404),
    };
  }

  const auth = await authorizeRecordModification(request, {
    recordSocietyId: String(bill.societyId),
    dueDate: bill.dueDate,
  });

  if (!auth.ok) {
    return { ok: false, response: auth.response };
  }

  return {
    ok: true,
    bill: {
      _id: String(bill._id),
      societyId: String(bill.societyId),
      dueDate: bill.dueDate,
    },
    scope: auth.scope,
  };
}

/**
 * Fetches a maintenance record and verifies the caller may modify it.
 */
export async function authorizeMaintenanceModification(
  request: NextRequest,
  maintenanceId: string
): Promise<{
  ok: true;
  maintenance: { _id: string; societyId: string; dueDate: Date };
  scope: AdminScope;
} | { ok: false; response: ReturnType<typeof apiError> }> {
  if (!isValidObjectId(maintenanceId)) {
    return {
      ok: false,
      response: apiError("Invalid maintenance id.", 400),
    };
  }

  const record = await Maintenance.findById(maintenanceId)
    .select("_id societyId dueDate")
    .lean();

  if (!record) {
    return {
      ok: false,
      response: apiError("Maintenance record not found.", 404),
    };
  }

  const auth = await authorizeRecordModification(request, {
    recordSocietyId: String(record.societyId),
    dueDate: record.dueDate,
  });

  if (!auth.ok) {
    return { ok: false, response: auth.response };
  }

  return {
    ok: true,
    maintenance: {
      _id: String(record._id),
      societyId: String(record.societyId),
      dueDate: record.dueDate,
    },
    scope: auth.scope,
  };
}
