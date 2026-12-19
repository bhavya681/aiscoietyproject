import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { billingPeriodFromDate } from "@/app/lib/billingRules";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import { resolveMaintenanceConfiguration } from "@/app/lib/maintenanceConfiguration";
import { resolvePricingForFlatDocument } from "@/app/lib/maintenancePricingService";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import { writeAuditLog } from "@/app/lib/audit";
import {
  MONTH_CUTOFF_MONTHS,
  resolveAdminScope,
} from "@/app/lib/adminAccess";

type MaintenanceItem = {
  _id: string;
  billId: string | null;
  billingPeriod: string;
  amount: number;
  pendingAmount: number;
  dueDate: string;
  status: "pending" | "paid" | "overdue";
  userId: { _id: string; name: string; email: string } | null;
};

function toMaintenanceItem(row: unknown): MaintenanceItem {
  const r = row as {
    _id: unknown;
  billId?: unknown;
  billingPeriod?: unknown;
    monthlyAmount?: unknown;
    pendingAmount?: unknown;
    dueDate?: Date | null;
    status?: string;
    userId: unknown;
  };

  return {
    _id: String(r._id),
    billId: r.billId ? String(r.billId) : null,
    billingPeriod: String(r.billingPeriod ?? ""),
    amount: Number(r.monthlyAmount ?? 0),
    pendingAmount: Number(r.pendingAmount ?? 0),
    dueDate: r.dueDate ? new Date(r.dueDate).toISOString() : "",
    status: (r.status ?? "pending") as "pending" | "paid" | "overdue",
    userId: r.userId
      ? {
          _id: String((r.userId as { _id: unknown })._id),
          name: String((r.userId as { name?: string }).name ?? ""),
          email: String((r.userId as { email?: string }).email ?? ""),
        }
      : null,
  };
}

/**
 * POST: Create maintenance records (society admin or platform admin).
 * Platform admin can create for any society; society admin only for their own.
 */
export async function POST(request: NextRequest) {
  try {
    const scope = await resolveAdminScope(request);

    if (!scope.ok) {
      return scope.response;
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const {
      userId,
      memberIds,
      amount,
      dueDate,
      societyId: targetSocietyId,
      pricingPlanId,
      usePricing,
      pricingDate,
    } =
      body as Record<string, unknown>;

    let societyId: string;

    if (scope.scope === "platform") {
      if (
        typeof targetSocietyId !== "string" ||
        !targetSocietyId ||
        !isValidObjectId(targetSocietyId)
      ) {
        return apiError("Platform admin must specify a valid societyId.", 400);
      }
      societyId = targetSocietyId;
    } else {
      societyId = scope.societyId!;
    }

    const pricingEnabled = usePricing === true || typeof pricingPlanId === "string";

    if (
      !pricingEnabled &&
      (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0)
    ) {
      return apiError("Amount must be a number greater than zero.", 400);
    }

    if (typeof dueDate !== "string" || Number.isNaN(Date.parse(dueDate))) {
      return apiError("A valid dueDate is required.", 400);
    }

    const normalizedDueDate = new Date(dueDate);
    const normalizedPricingDate =
      typeof pricingDate === "string" ? new Date(pricingDate) : normalizedDueDate;

    if (Number.isNaN(normalizedPricingDate.getTime())) {
      return apiError("A valid pricingDate is required.", 400);
    }

    const billingPeriod = billingPeriodFromDate(normalizedDueDate);
    const locked = await isPeriodLocked(societyId, billingPeriod);
    if (locked) {
      return apiError(
        "This financial period is locked. Cannot create maintenance records for locked periods.",
        409
      );
    }

    const resolvedUserIds: string[] = [];

    if (Array.isArray(memberIds) && memberIds.length > 0) {
      for (const id of memberIds) {
        if (typeof id === "string" && isValidObjectId(id)) {
          resolvedUserIds.push(id);
        }
      }

      if (resolvedUserIds.length === 0) {
        return apiError("At least one valid member id is required.", 400);
      }
    } else {
      if (typeof userId !== "string" || !userId || !isValidObjectId(userId)) {
        return apiError("A valid resident id is required.", 400);
      }
      resolvedUserIds.push(userId);
    }

    const memberships = await Membership.find({
      userId: { $in: resolvedUserIds },
      societyId,
    }).select("_id userId").lean();

    const foundUserIds = new Set(memberships.map((m) => String(m.userId)));

    for (const id of resolvedUserIds) {
      if (!foundUserIds.has(id)) {
        return apiError(`Member ${id} is not part of this society.`, 404);
      }
    }

    const associations = pricingEnabled
      ? await FlatMemberAssociation.find({
          societyId,
          userId: { $in: resolvedUserIds },
          status: "approved",
        })
          .sort({ isPrimary: -1, createdAt: 1 })
          .populate("flatId")
          .lean()
      : [];
    const primaryByUser = new Map<string, any>();
    for (const association of associations) {
      const key = String(association.userId);
      const current = primaryByUser.get(key);
      if (!current || association.isPrimary) primaryByUser.set(key, association);
    }

    const created: unknown[] = [];
    const skipped: { userId: string; reason: string }[] = [];

    for (const membership of memberships) {
      const existing = await Maintenance.findOne({
        userId: membership.userId,
        societyId,
        dueDate: normalizedDueDate,
      }).lean();

      if (existing) {
        continue;
      }

      let flatDoc: any = null;
      let associationId: string | null = null;
      if (pricingEnabled) {
        const association = primaryByUser.get(String(membership.userId));
        associationId = association ? String(association._id) : null;
        flatDoc = association?.flatId ?? null;

        if (!flatDoc && (membership as any).flat) {
          const matchingFlats = await Flat.find({
            societyId,
            number: (membership as any).flat,
            active: { $ne: false },
          }).lean();
          if (matchingFlats.length === 1) flatDoc = matchingFlats[0];
        }

        if (!flatDoc || typeof flatDoc !== "object") {
          skipped.push({
            userId: String(membership.userId),
            reason: "No approved flat assignment is available for pricing.",
          });
          continue;
        }
      }

      let monthlyAmount = amount as number;
      let pricingFields: Record<string, unknown> = {};
      if (pricingEnabled) {
        const flatConfiguration = await resolveMaintenanceConfiguration({
          societyId,
          flatId: String(flatDoc._id),
          wingId: String(flatDoc.wingId),
          buildingId: String(flatDoc.buildingId),
          bhkType: String(flatDoc.bhkType),
          carpetAreaSqft: flatDoc.carpetArea ?? null,
          builtupAreaSqft: flatDoc.builtupArea ?? null,
          parkingAvailable: Boolean(flatDoc.parkingAvailable),
          parkingSlots: Number(flatDoc.parkingSlots ?? 0),
          occupancyStatus: flatDoc.occupancyStatus,
          onDate: normalizedPricingDate,
        });

        if (flatConfiguration?.scope === "flat") {
          monthlyAmount = flatConfiguration.amountPaise / 100;
          if (!Number.isSafeInteger(flatConfiguration.amountPaise) || flatConfiguration.amountPaise <= 0) {
            skipped.push({ userId: String(membership.userId), reason: "The flat maintenance rate needs a valid amount and area." });
            continue;
          }
          pricingFields = {
            flatId: flatDoc._id,
            associationId,
            rateConfigurationId: flatConfiguration._id,
            rateSnapshotPaise: flatConfiguration.amountPaise,
          };
        } else {
          const resolution = await resolvePricingForFlatDocument(
            societyId,
            flatDoc,
            normalizedPricingDate,
            typeof pricingPlanId === "string" ? pricingPlanId : undefined
          );
          if (!resolution) {
            skipped.push({ userId: String(membership.userId), reason: "No active pricing plan covers this flat and date." });
            continue;
          }
          if (resolution.calculation.status === "no_match") {
            skipped.push({ userId: String(membership.userId), reason: `No pricing rule matched Flat ${flatDoc.number}; review the pricing rules.` });
            continue;
          }
          monthlyAmount = resolution.calculation.totalPaise / 100;
          pricingFields = {
            flatId: flatDoc._id,
            associationId,
            rateSnapshotPaise: resolution.calculation.totalPaise,
            pricingPlanId: resolution.planId,
            pricingVersionId: resolution.versionId,
            pricingVersion: resolution.versionNumber,
            pricingCalculatedAt: new Date(resolution.calculation.calculationDate),
            pricingSnapshot: {
              planId: resolution.planId,
              planName: resolution.planName,
              versionId: resolution.versionId,
              version: resolution.versionNumber,
              calculation: resolution.calculation,
              config: resolution.config,
            },
          };
        }
      }

      const row = await Maintenance.create({
        userId: membership.userId,
        societyId,
        billingPeriod,
        monthlyAmount,
        pendingAmount: monthlyAmount,
        dueDate: normalizedDueDate,
        status: "pending",
        ...pricingFields,
      });

      created.push(row);
    }

    await writeAuditLog({
      societyId,
      actorId: scope.actorId,
      action: "maintenance.created",
      entityType: "Maintenance",
      entityId: String((created[0] as { _id: unknown })?._id ?? ""),
      after: {
        count: created.length,
        amount: pricingEnabled ? null : amount,
        dueDate,
        societyId,
        pricingEnabled,
        pricingPlanId: typeof pricingPlanId === "string" ? pricingPlanId : null,
        skippedCount: skipped.length,
      },
    });

    return apiSuccess(
      { maintenance: created, count: created.length, skipped, scope, societyId },
      `Maintenance record${created.length === 1 ? "" : "s"} created successfully.`,
      201
    );
  } catch (error) {
    console.error("Create maintenance error:", error);
    const msg = error instanceof Error ? error.message : "Internal server error.";
    return apiError(msg, 500);
  }
}

/**
 * GET: List maintenance records.
 * - Platform admin: all societies by default, or one society with ?societyId=...
 * - Society admin: their active society only
 * - ?all=true returns all records (admin view); otherwise current user's records
 */
export async function GET(request: NextRequest) {
  try {
    const scope = await resolveAdminScope(request);

    if (!scope.ok) {
      return scope.response;
    }

    const { searchParams } = new URL(request.url);
    const querySocietyId = searchParams.get("societyId");

    let societyId: string | null = null;

    if (scope.scope === "platform") {
      if (querySocietyId && isValidObjectId(querySocietyId)) {
        societyId = querySocietyId;
      }
    } else {
      societyId = scope.societyId!;
    }

    const filter: Record<string, unknown> = societyId ? { societyId } : {};

    const rows = await Maintenance.find(filter)
      .populate("userId", "name email")
      .sort({ dueDate: -1 })
      .lean();

    const maintenance: MaintenanceItem[] = rows.map(toMaintenanceItem);

    return apiSuccess(
      { maintenance, societyId, scope, count: maintenance.length },
      "Maintenance fetched.",
      200
    );
  } catch (error) {
    console.error("Get maintenance error:", error);

    return apiError("Internal server error.", 500);
  }
}
