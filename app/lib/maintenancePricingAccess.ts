import type { NextRequest } from "next/server";

import { apiError } from "@/app/lib/apiResponse";
import { canManageSociety, getSocietyContext, hasSocietyPermission } from "@/app/lib/society";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";

export type PricingAccess = {
  societyId: string;
  actorId: string;
  platformAdmin: boolean;
  membershipRole: string;
};

export type PricingAccessResult =
  | { ok: true; access: PricingAccess }
  | { ok: false; response: ReturnType<typeof apiError> };

export async function resolvePricingAccess(
  request: NextRequest,
  options: { mutation?: boolean; societyId?: string | null } = {}
): Promise<PricingAccessResult> {
  const platform = await requirePlatformAdmin(request);

  if (platform.ok) {
    let societyId = options.societyId ?? null;

    if (!societyId) {
      const context = await getSocietyContext(request);
      if (context.ok) societyId = context.context.societyId;
    }

    if (!societyId) {
      return {
        ok: false,
        response: apiError("A societyId is required for platform admin pricing access.", 400),
      };
    }

    return {
      ok: true,
      access: {
        societyId,
        actorId: platform.context.auth.userId,
        platformAdmin: true,
        membershipRole: "platform_admin",
      },
    };
  }

  const context = await getSocietyContext(request);

  if (!context.ok) {
    return { ok: false, response: apiError(context.message, context.status) };
  }

  if (options.mutation) {
    if (!canManageSociety(context.context.membershipRole)) {
      return {
        ok: false,
        response: apiError("Only society administrators can configure pricing.", 403),
      };
    }
  } else if (!hasSocietyPermission(context.context.membershipRole, "prepare_financials")) {
    return {
      ok: false,
      response: apiError("You do not have access to maintenance pricing.", 403),
    };
  }

  return {
    ok: true,
    access: {
      societyId: context.context.societyId,
      actorId: context.context.auth.userId,
      platformAdmin: false,
      membershipRole: context.context.membershipRole,
    },
  };
}