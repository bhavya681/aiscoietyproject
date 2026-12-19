import { randomBytes } from "node:crypto";

import { Types, type ClientSession } from "mongoose";

import { financialYearForPeriod, isValidBillingPeriod } from "@/app/lib/billingRules";
import { writeAuditLog } from "@/app/lib/audit";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { paiseToRupees } from "@/app/lib/money";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import { syncBillMirror } from "@/app/lib/billIntegrity";
import { resolvePricingForFlatDocument } from "@/app/lib/maintenancePricingService";
import type { PricingCalculation, PricingPlanConfig } from "@/app/lib/maintenancePricing";
import Membership, {
  type MembershipRole,
  type MembershipStatus,
} from "@/app/models/Membership";
import Bill from "@/app/models/Bill";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Maintenance from "@/app/models/Maintenance";
import MaintenancePricingPlan from "@/app/models/MaintenancePricingPlan";

type EligibleMember = {
  userId: string;
  membershipId: string;
  name: string;
  email: string;
  flat: string;
  role: MembershipRole;
};

type SkippedMember = {
  userId?: string;
  membershipId?: string;
  name?: string;
  reason: string;
};

type MembershipRow = {
  _id: unknown;
  userId:
    | { _id: unknown; name: string; email: string }
    | string
    | null;
  role: MembershipRole;
  status: MembershipStatus;
  flat?: string;
};

export type GenerateBillsInput = {
  societyId: string;
  societySlug: string;
  billingPeriod: string;
  amountPaise: number;
  dueDate: Date;
  creatorId: string;
  userIds?: string[];
  preview?: boolean;
  requestId?: string;
  reason?: string;
  societyLevel?: boolean;
  bypassFinancialLock?: boolean;
  pricingPlanId?: string;
  usePricing?: boolean;
  pricingDate?: Date;
};

type PlannedMember = EligibleMember & {
  amountPaise: number;
  flatId: string | null;
  associationId: string | null;
  pricing: {
    planId: string;
    planName: string;
    versionId: string;
    versionNumber: number;
    calculation: PricingCalculation;
    config: PricingPlanConfig;
  } | null;
};

export type GeneratedBill = ReturnType<typeof serializeBill>;

export type GenerateBillsResult = {
  ok: true;
  preview: boolean;
  billingPeriod: string;
  eligible: EligibleMember[];
  created: GeneratedBill[];
  skipped: SkippedMember[];
  totalAmountPaise: number;
  replayed?: boolean;
};

function buildBillNumber(slug: string, billingPeriod: string): string {
  const prefix = slug
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12) || "SOCIETY";
  const suffix = randomBytes(4).toString("hex").toUpperCase();

  return `BILL-${prefix}-${billingPeriod.replace("-", "")}-${suffix}`;
}

function readString(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value;
  }

  if (value && typeof value === "object" && "_id" in value) {
    return String((value as { _id: unknown })._id);
  }

  return fallback;
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: number }).code === 11000
  );
}

async function duplicateReason(
  input: GenerateBillsInput,
  member: EligibleMember,
  session: ClientSession | null
): Promise<string | null> {
  const billQuery = Bill.exists({
    societyId: input.societyId,
    userId: member.userId,
    billingPeriod: input.billingPeriod,
  });
  const duplicateBill = session
    ? await billQuery.session(session)
    : await billQuery;

  if (duplicateBill) {
    return "A bill already exists for this billing period.";
  }

  const periodStart = new Date(`${input.billingPeriod}-01T00:00:00.000Z`);
  const periodEnd = new Date(periodStart);

  periodEnd.setUTCMonth(periodStart.getUTCMonth() + 1);

  const maintenanceQuery = Maintenance.exists({
    societyId: input.societyId,
    userId: member.userId,
    dueDate: { $gte: periodStart, $lt: periodEnd },
  });
  const legacyMaintenance = session
    ? await maintenanceQuery.session(session)
    : await maintenanceQuery;

  if (legacyMaintenance) {
    return "A maintenance record already exists for this due date.";
  }

  return null;
}

export function serializeBill(bill: unknown): Record<string, unknown> {
  const row = bill as Record<string, unknown>;
  const id = String(row._id ?? "");
  const number = (value: unknown): number =>
    typeof value === "number" ? value : Number(value ?? 0);
  const principalPaise = number(row.principalPaise);
  const interestPaise = number(row.interestPaise);
  const paidInterestPaise = number(row.paidInterestPaise);
  const waivedInterestPaise = number(row.waivedInterestPaise);
  const penaltyPaise = number(row.penaltyPaise);
  const paidPenaltyPaise = number(row.paidPenaltyPaise);
  const waivedPenaltyPaise = number(row.waivedPenaltyPaise);
  const interestDuePaise = Math.max(
    0,
    interestPaise - paidInterestPaise - waivedInterestPaise
  );
  const penaltyDuePaise = Math.max(
    0,
    penaltyPaise - paidPenaltyPaise - waivedPenaltyPaise
  );
  const outstandingPaise =
    number(row.outstandingPrincipalPaise) + interestDuePaise + penaltyDuePaise;
  const totalPayablePaise = principalPaise + interestPaise + penaltyPaise;

  return {
    _id: id,
    id,
    billNumber: String(row.billNumber ?? ""),
    societyId: readString(row.societyId),
    userId: readString(row.userId),
    membershipId: readString(row.membershipId),
    flat: String(row.flat ?? ""),
    billingPeriod: String(row.billingPeriod ?? ""),
    financialYear: String(row.financialYear ?? ""),
    issueDate: row.issueDate ?? null,
    dueDate: row.dueDate ?? null,
    principalPaise,
    paidPrincipalPaise: number(row.paidPrincipalPaise),
    outstandingPrincipalPaise: number(row.outstandingPrincipalPaise),
    interestPaise,
    paidInterestPaise,
    waivedInterestPaise,
    interestDuePaise,
    penaltyPaise,
    paidPenaltyPaise,
    waivedPenaltyPaise,
    penaltyDuePaise,
    outstandingPaise,
    totalPayablePaise,
    principal: paiseToRupees(principalPaise),
    outstandingPrincipal: paiseToRupees(number(row.outstandingPrincipalPaise)),
    totalPayable: paiseToRupees(totalPayablePaise),
    status: String(row.status ?? "issued"),
    paymentStatus: String(row.paymentStatus ?? "unpaid"),
    reason: String(row.reason ?? ""),
    pricingPlanId: readString(row.pricingPlanId),
    pricingVersionId: readString(row.pricingVersionId),
    pricingVersion: row.pricingVersion === undefined || row.pricingVersion === null ? null : Number(row.pricingVersion),
    pricingStatus: row.pricingStatus ? String(row.pricingStatus) : null,
    pricingCalculatedAt: row.pricingCalculatedAt ?? null,
    pricingSnapshot: row.pricingSnapshot ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
  };
}

function toEligible(member: PlannedMember): EligibleMember {
  return {
    userId: member.userId,
    membershipId: member.membershipId,
    name: member.name,
    email: member.email,
    flat: member.flat,
    role: member.role,
  };
}

function buildPricingSnapshot(
  pricing: NonNullable<PlannedMember["pricing"]>,
  member: PlannedMember
): Record<string, unknown> {
  const { calculation, config } = pricing;

  return {
    planId: pricing.planId,
    planName: pricing.planName,
    versionId: pricing.versionId,
    versionNumber: pricing.versionNumber,
    calculationDate: calculation.calculationDate,
    status: calculation.status,
    appliedRuleId: calculation.appliedRuleId,
    appliedRuleName: calculation.appliedRuleName,
    appliedRulePriority: calculation.appliedRulePriority,
    isDefault: calculation.isDefault,
    matchedRuleIds: calculation.matchedRuleIds,
    candidateRules: calculation.candidateRules,
    conflict: calculation.conflict,
    warnings: calculation.warnings,
    flat: calculation.flat,
    breakdown: {
      baseMaintenancePaise: calculation.baseMaintenancePaise,
      areaChargePaise: calculation.areaChargePaise,
      parkingChargePaise: calculation.parkingChargePaise,
      rentalSurchargePaise: calculation.rentalSurchargePaise,
      otherChargesPaise: calculation.otherChargesPaise,
      totalPaise: calculation.totalPaise,
    },
    pricingConfig: {
      effectiveFrom: config.effectiveFrom,
      effectiveTo: config.effectiveTo,
      defaultRuleId: config.defaultRuleId,
      rules: config.rules,
      parkingCharges: config.parkingCharges,
      rentalSurcharge: config.rentalSurcharge,
    },
    billedFlat: {
      flatId: member.flatId,
      flatNumber: member.flat,
      membershipId: member.membershipId,
      associationId: member.associationId,
    },
  };
}

export async function generateBills(
  input: GenerateBillsInput
): Promise<GenerateBillsResult> {
  if (!isValidBillingPeriod(input.billingPeriod)) {
    throw new RangeError("Invalid billing period.");
  }

  if (Number.isNaN(input.dueDate.getTime())) {
    throw new RangeError("Invalid due date.");
  }

  if (!input.reason || typeof input.reason !== "string" || !input.reason.trim()) {
    throw new RangeError("Reason is required for bill generation.");
  }

  const pricingPlan = input.pricingPlanId
    ? await MaintenancePricingPlan.findOne({
        _id: input.pricingPlanId,
        societyId: input.societyId,
        status: "active",
      }).lean()
    : await MaintenancePricingPlan.findOne({ societyId: input.societyId, status: "active" })
        .sort({ updatedAt: -1 })
        .lean();

  const pricingEnabled = input.usePricing !== false && Boolean(pricingPlan);

  if (!pricingEnabled && (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)) {
    throw new RangeError("Invalid amount.");
  }

  const locked = await isPeriodLocked(input.societyId, input.billingPeriod);
  if (locked && !input.bypassFinancialLock) {
    throw new RangeError("This billing period is locked. Contact platform administrator for modifications.");
  }

  const membershipFilter: Record<string, unknown> = {
    societyId: input.societyId,
    status: "active",
  };

  if (input.userIds?.length) {
    membershipFilter.userId = { $in: input.userIds };
  }

  const membershipRows = (await Membership.find(membershipFilter)
    .populate("userId", "name email")
    .lean()) as unknown as MembershipRow[];

  const eligible: EligibleMember[] = [];
  const skipped: SkippedMember[] = [];

  for (const membership of membershipRows) {
    const user = membership.userId;

    if (!user || typeof user === "string") {
      skipped.push({
        membershipId: String(membership._id),
        reason: "Member account not found.",
      });
      continue;
    }

    eligible.push({
      userId: String(user._id),
      membershipId: String(membership._id),
      name: user.name,
      email: user.email,
      flat: membership.flat ?? "",
      role: membership.role,
    });
  }

  const foundUserIds = new Set(eligible.map((member) => member.userId));

  for (const userId of input.userIds ?? []) {
    if (!foundUserIds.has(userId)) {
      skipped.push({ userId, reason: "Not an active member of this society." });
    }
  }

  const associations = await FlatMemberAssociation.find({
    societyId: input.societyId,
    status: "approved",
  })
    .sort({ isPrimary: -1, createdAt: 1 })
    .populate("flatId")
    .lean();
  const primaryByUser = new Map<string, any>();
  for (const association of associations) {
    const userId = String(association.userId);
    const existing = primaryByUser.get(userId);
    if (!existing || association.isPrimary) primaryByUser.set(userId, association);
  }

  const pricingDate = input.pricingDate ?? new Date(`${input.billingPeriod}-01T00:00:00.000Z`);
  const planned: PlannedMember[] = [];

  for (const member of eligible) {
    let flatDoc: any = null;
    let associationId: string | null = null;

    const association = primaryByUser.get(member.userId) ?? null;
    if (association) {
      associationId = String(association._id);
      flatDoc = association.flatId;
      if (flatDoc && typeof flatDoc === "object" === false) {
        flatDoc = await Flat.findById(flatDoc).lean();
      }
    }

    if (!flatDoc) {
      if (!member.flat) {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: "No flat is assigned to this member.",
        });
        continue;
      }
      const flats = await Flat.find({
        societyId: input.societyId,
        number: member.flat,
        active: { $ne: false },
      })
        .select("_id number")
        .lean();
      if (flats.length === 0) {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: `Flat "${member.flat}" was not found.`,
        });
        continue;
      }
      if (flats.length > 1) {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: `Flat "${member.flat}" matches multiple flats. Assign a primary flat association.`,
        });
        continue;
      }
      flatDoc = flats[0];
    }

    if (!flatDoc) {
      skipped.push({
        userId: member.userId,
        name: member.name,
        reason: "The flat for this member could not be loaded.",
      });
      continue;
    }

    let amountPaise = input.amountPaise;
    let pricing: PlannedMember["pricing"] = null;

    if (pricingEnabled) {
      const resolution = await resolvePricingForFlatDocument(
        input.societyId,
        flatDoc,
        pricingDate
      );
      if (!resolution) {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: `No active pricing plan covers Flat ${flatDoc.number} for ${input.billingPeriod}.`,
        });
        continue;
      }
      if (resolution.calculation.status === "no_match") {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: `No pricing rule matched Flat ${flatDoc.number}; flagged for admin review.`,
        });
        continue;
      }
      amountPaise = resolution.calculation.totalPaise;
      pricing = {
        planId: resolution.planId,
        planName: resolution.planName,
        versionId: resolution.versionId,
        versionNumber: resolution.versionNumber,
        calculation: resolution.calculation,
        config: resolution.config,
      };
    }

    planned.push({
      ...member,
      amountPaise,
      flatId: String(flatDoc._id),
      associationId,
      pricing,
    });
  }

  if (input.preview) {
    return runInTransaction(async (session) => {
      const previewEligible: PlannedMember[] = [];

      for (const member of planned) {
        const reason = await duplicateReason(input, member, session);

        if (reason) {
          skipped.push({
            userId: member.userId,
            name: member.name,
            reason,
          });
          continue;
        }

        previewEligible.push(member);
      }

      return {
        ok: true,
        preview: true,
        billingPeriod: input.billingPeriod,
        eligible: previewEligible.map((member) => ({
          userId: member.userId,
          membershipId: member.membershipId,
          name: member.name,
          email: member.email,
          flat: member.flat,
          role: member.role,
        })),
        created: [],
        skipped,
        totalAmountPaise: previewEligible.reduce(
          (sum, member) => sum + member.amountPaise,
          0
        ),
        replayed: false,
      };
    });
  }

  const financialYear = financialYearForPeriod(input.billingPeriod);
  const issueDate = new Date();

  return runInTransaction(async (session) => {
    const created: GeneratedBill[] = [];

for (const member of planned) {
      const reason = await duplicateReason(input, member, session);

      if (reason) {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason,
        });
        continue;
      }

      const snapshot = member.pricing
        ? buildPricingSnapshot(member.pricing, member)
        : null;

      try {
        const bill = await Bill.create(
          [
            {
              societyId: input.societyId,
              userId: member.userId,
              membershipId: member.membershipId,
              flat: member.flat,
              billNumber: buildBillNumber(
                input.societySlug,
                input.billingPeriod
              ),
              billingPeriod: input.billingPeriod,
              financialYear,
              issueDate,
              dueDate: input.dueDate,
              principalPaise: member.amountPaise,
              paidPrincipalPaise: 0,
              outstandingPrincipalPaise: member.amountPaise,
              interestPaise: 0,
              paidInterestPaise: 0,
              waivedInterestPaise: 0,
              penaltyPaise: 0,
              paidPenaltyPaise: 0,
              waivedPenaltyPaise: 0,
              totalPayablePaise: member.amountPaise,
              outstandingPaise: member.amountPaise,
              status: "issued",
              paymentStatus: "unpaid",
              createdBy: input.creatorId,
              source: input.userIds?.length ? "individual" : "bulk",
              reason: input.reason ?? "",
              pricingPlanId: member.pricing?.planId ?? null,
              pricingVersionId: member.pricing?.versionId ?? null,
              pricingVersion: member.pricing?.versionNumber ?? null,
              pricingStatus: member.pricing?.calculation.status ?? null,
              pricingCalculatedAt: member.pricing
                ? new Date(member.pricing.calculation.calculationDate)
                : null,
              pricingMatchedRuleIds: member.pricing
                ? member.pricing.calculation.matchedRuleIds.map((ruleId) => new Types.ObjectId(ruleId))
                : [],
              pricingSnapshot: snapshot,
              metadata: {
                pricing: snapshot,
                rateConfigurationId: null,
                rateSnapshotPaise: member.amountPaise,
              },
            },
          ],
          { session: session ?? undefined }
        );

        await Maintenance.create(
          [
            {
              userId: member.userId,
              societyId: input.societyId,
              billId: bill[0]._id,
              flatId: member.flatId,
              associationId: member.associationId,
              billingPeriod: input.billingPeriod,
              monthlyAmount: paiseToRupees(member.amountPaise),
              pendingAmount: paiseToRupees(member.amountPaise),
              dueDate: input.dueDate,
              status: "pending",
              rateConfigurationId: null,
              rateSnapshotPaise: member.amountPaise,
              pricingPlanId: member.pricing?.planId ?? null,
              pricingVersionId: member.pricing?.versionId ?? null,
              pricingVersion: member.pricing?.versionNumber ?? null,
              pricingCalculatedAt: member.pricing
                ? new Date(member.pricing.calculation.calculationDate)
                : null,
              pricingSnapshot: snapshot,
            },
          ],
          { session: session ?? undefined }
        );

        created.push(serializeBill(bill[0]));
      } catch (error) {
        // A concurrent batch may have won the unique (society, user, period)
        // index between the check and the insert. Treat it as a skip rather
        // than failing the whole batch with a 500.
        if (!isDuplicateKeyError(error)) {
          throw error;
        }

        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: "A bill already exists for this billing period.",
        });
      }
    }

    if (created.length > 0) {
      await writeAuditLog(
        {
          societyId: input.societyId,
          actorId: input.creatorId,
          action: "bill.generated",
          entityType: "BillBatch",
          entityId: input.billingPeriod,
          after: {
            count: created.length,
            totalAmountPaise: created.reduce(
              (sum, bill) => sum + Number(bill.principalPaise ?? 0),
              0
            ),
            billingPeriod: input.billingPeriod,
            financialYear,
            usesPricing: pricingEnabled,
            pricingPlanId: pricingPlan ? String(pricingPlan._id) : null,
            pricingVersion:
              planned.find((member) => member.pricing)?.pricing?.versionNumber ?? null,
            skippedCount: skipped.length,
          },
          requestId: input.requestId,
        },
        session ?? undefined
      );
    }

    return {
      ok: true,
      preview: false,
      billingPeriod: input.billingPeriod,
      eligible: planned.map(toEligible),
      created,
      skipped,
      totalAmountPaise: created.reduce(
        (sum, bill) => sum + Number(bill.principalPaise ?? 0),
        0
      ),
      replayed: false,
    };
  });
}

export async function generateSocietyBill(
  input: GenerateBillsInput
): Promise<{
  ok: true;
  preview: boolean;
  billingPeriod: string;
  created: Record<string, unknown>[];
  skipped: SkippedMember[];
  totalAmountPaise: number;
}> {
  if (!isValidBillingPeriod(input.billingPeriod)) {
    throw new RangeError("Invalid billing period.");
  }

  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new RangeError("Invalid amount.");
  }

  if (Number.isNaN(input.dueDate.getTime())) {
    throw new RangeError("Invalid due date.");
  }

  if (!input.reason || typeof input.reason !== "string" || !input.reason.trim()) {
    throw new RangeError("Reason is required for bill generation.");
  }

  const locked = await isPeriodLocked(input.societyId, input.billingPeriod);
  if (locked) {
    throw new RangeError("This billing period is locked. Contact platform administrator for modifications.");
  }

  const existing = await Bill.exists({
    societyId: input.societyId,
    billingPeriod: input.billingPeriod,
    $or: [{ userId: null }, { userId: { $exists: false } }],
  });

  if (existing) {
    throw new RangeError("A society-level bill already exists for this billing period.");
  }

  if (input.preview) {
    return {
      ok: true,
      preview: true,
      billingPeriod: input.billingPeriod,
      created: [],
      skipped: [],
      totalAmountPaise: input.amountPaise,
    };
  }

  const financialYear = financialYearForPeriod(input.billingPeriod);
  const issueDate = new Date();
  const billNumber = buildBillNumber(input.societySlug, input.billingPeriod);

  const createBill = async (session: ClientSession | null) => {
    const [bill] = await Bill.create(
      [
        {
          societyId: input.societyId,
          userId: null,
          membershipId: null,
          flat: "",
          billNumber,
          billingPeriod: input.billingPeriod,
          financialYear,
          issueDate,
          dueDate: input.dueDate,
          principalPaise: input.amountPaise,
          paidPrincipalPaise: 0,
          outstandingPrincipalPaise: input.amountPaise,
          interestPaise: 0,
          paidInterestPaise: 0,
          waivedInterestPaise: 0,
          penaltyPaise: 0,
          paidPenaltyPaise: 0,
          waivedPenaltyPaise: 0,
          totalPayablePaise: input.amountPaise,
          outstandingPaise: input.amountPaise,
          status: "issued",
          paymentStatus: "unpaid",
          createdBy: input.creatorId,
          source: "individual",
          reason: (input.reason || "").trim(),
          metadata: { societyLevel: true },
        },
      ],
      { session: session ?? undefined }
    );

    await writeAuditLog(
      {
        societyId: input.societyId,
        actorId: input.creatorId,
        action: "bill.generated",
        entityType: "Bill",
        entityId: String(bill._id),
        after: {
          billNumber,
          amountPaise: input.amountPaise,
          billingPeriod: input.billingPeriod,
          financialYear,
          reason: (input.reason || "").trim(),
          societyLevel: true,
        },
        requestId: input.requestId,
      },
      session ?? undefined
    );

    return {
      ok: true as const,
      preview: false,
      billingPeriod: input.billingPeriod,
      created: [serializeBill(bill)],
      skipped: [],
      totalAmountPaise: input.amountPaise,
    };
  };

  try {
    return await runInTransaction((session) => createBill(session));
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new RangeError("A society-level bill already exists for this billing period.");
    }
    // Fallback: MongoDB transactions require a replica set. If unavailable,
    // write without a session so the bill is still created.
    try {
      return await createBill(null);
    } catch (fallbackError) {
      if (isDuplicateKeyError(fallbackError)) {
        throw new RangeError("A society-level bill already exists for this billing period.");
      }
      throw fallbackError;
    }
  }
}

export async function listBills(options: {
  societyId: string;
  userId?: string;
  flatId?: string;
  billingPeriod?: string;
  status?: string;
  page?: number;
  limit?: number;
  all?: boolean;
}): Promise<{
  bills: Record<string, unknown>[];
  total: number;
  page: number;
  limit: number;
}> {
  const filter: Record<string, unknown> = {
    societyId: options.societyId,
  };

  if (options.userId) {
    filter.userId = options.userId;
  }

  if (options.flatId) {
    filter.flatId = options.flatId;
  }

  if (options.billingPeriod) {
    filter.billingPeriod = options.billingPeriod;
  }

  if (options.status) {
    filter.status = options.status;
  }

  const maintenanceFilter: Record<string, unknown> = {
    societyId: options.societyId,
    billId: null,
  };
  if (options.userId) maintenanceFilter.userId = options.userId;
  if (options.flatId) maintenanceFilter.flatId = options.flatId;
  if (options.status) {
    const statusMap: Record<string, string> = { paid: "paid", overdue: "overdue", issued: "pending", partially_paid: "pending", draft: "pending", cancelled: "__none__" };
    const mStatus = statusMap[options.status];
    if (mStatus === "__none__") maintenanceFilter.status = "__none__";
    else if (mStatus) maintenanceFilter.status = mStatus;
  }

  const [billRows, maintenanceRows] = await Promise.all([
    Bill.find(filter).sort({ dueDate: -1, createdAt: -1 }).lean(),
    Maintenance.find(maintenanceFilter).sort({ dueDate: -1, createdAt: -1 }).lean(),
  ]);

  const maintenanceAsBills = maintenanceRows.map((m: any) => ({
    _id: String(m._id),
    id: String(m._id),
    billNumber: `MAINT-${String(m._id).slice(-8).toUpperCase()}`,
    societyId: readString(m.societyId),
    userId: readString(m.userId),
    membershipId: "",
    flat: "",
    billingPeriod: `Maintenance ${new Date(m.dueDate).toISOString().slice(0, 7)}`,
    financialYear: "",
    issueDate: m.createdAt ?? null,
    dueDate: m.dueDate ?? null,
    principalPaise: Math.round(Number(m.monthlyAmount ?? 0) * 100),
    paidPrincipalPaise: Math.round((Number(m.monthlyAmount ?? 0) - Number(m.pendingAmount ?? 0)) * 100),
    outstandingPrincipalPaise: Math.round(Number(m.pendingAmount ?? 0) * 100),
    interestPaise: 0,
    paidInterestPaise: 0,
    waivedInterestPaise: 0,
    penaltyPaise: 0,
    paidPenaltyPaise: 0,
    waivedPenaltyPaise: 0,
    totalPayablePaise: Math.round(Number(m.monthlyAmount ?? 0) * 100),
    outstandingPaise: Math.round(Number(m.pendingAmount ?? 0) * 100),
    status: m.status === "paid" ? "paid" : m.status === "overdue" ? "overdue" : "issued",
    paymentStatus: m.status === "paid" ? "paid" : "unpaid",
    reason: "Maintenance charge",
    createdAt: m.createdAt ?? null,
    updatedAt: m.updatedAt ?? null,
    source: "maintenance",
  }));

  let allBills = [...billRows.map(serializeBill), ...maintenanceAsBills].sort(
    (a: any, b: any) => {
      const aDate = new Date(a.dueDate ?? a.createdAt ?? 0).getTime();
      const bDate = new Date(b.dueDate ?? b.createdAt ?? 0).getTime();
      return bDate - aDate;
    }
  );
  if (options.billingPeriod) {
    // maintenance rows don't carry billingPeriod; keep bills matching period and maintenance matching month
    const month = options.billingPeriod;
    allBills = allBills.filter((b: any) => String(b.billingPeriod ?? "").includes(month) || (b.source === "maintenance" && String(b.dueDate ?? "").startsWith(month)));
  }

  if (options.all) {
    return {
      bills: allBills,
      total: allBills.length,
      page: 1,
      limit: allBills.length,
    };
  }

  const page = options.page ?? 1;
  const limit = options.limit ?? 25;
  const skip = (page - 1) * limit;

  return {
    bills: allBills.slice(skip, skip + limit),
    total: allBills.length,
    page,
    limit,
  };
}

export async function getBill(options: {
  societyId: string;
  billId: string;
  userId?: string;
}): Promise<Record<string, unknown> | null> {
  const filter: Record<string, unknown> = {
    _id: options.billId,
    societyId: options.societyId,
  };

  if (options.userId) {
    filter.userId = options.userId;
  }

  const bill = await Bill.findOne(filter).lean();

  return bill ? serializeBill(bill) : null;
}

export function billDuePaise(bill: Record<string, unknown>): number {
  const principal = Number(bill.principalPaise ?? 0);
  const paidPrincipal = Number(bill.paidPrincipalPaise ?? 0);
  const interest = Number(bill.interestPaise ?? 0);
  const paidInterest = Number(bill.paidInterestPaise ?? 0);
  const waivedInterest = Number(bill.waivedInterestPaise ?? 0);
  const penalty = Number(bill.penaltyPaise ?? 0);
  const paidPenalty = Number(bill.paidPenaltyPaise ?? 0);
  const waivedPenalty = Number(bill.waivedPenaltyPaise ?? 0);
  const interestDue = Math.max(0, interest - paidInterest - waivedInterest);
  const penaltyDue = Math.max(0, penalty - paidPenalty - waivedPenalty);
  return Math.max(0, principal - paidPrincipal) + interestDue + penaltyDue;
}

export async function updateBill(options: {
  societyId: string;
  billId: string;
  update: Record<string, unknown>;
  actorId: string;
}): Promise<Record<string, unknown> | null> {
  return runInTransaction(async (session) => {
    const bill = await Bill.findOneAndUpdate(
      { _id: options.billId, societyId: options.societyId },
      { $set: options.update },
      { new: true, runValidators: true, session: session ?? undefined }
    ).lean();

    if (!bill) return null;

    await Maintenance.updateMany(
      { societyId: options.societyId, billId: options.billId },
      {
        $set: {
          monthlyAmount: paiseToRupees(Number(bill.principalPaise ?? 0)),
          dueDate: bill.dueDate,
        },
      },
      { session: session ?? undefined }
    );
    const outstandingPaise = Number(bill.outstandingPaise ?? 0);
    const status = outstandingPaise === 0
      ? "paid"
      : new Date(bill.dueDate).getTime() < Date.now()
        ? "overdue"
        : "pending";
    if (session) {
      await syncBillMirror(options.societyId, options.billId, session);
    } else {
      await Maintenance.updateMany(
        { societyId: options.societyId, billId: options.billId },
        { $set: { pendingAmount: paiseToRupees(outstandingPaise), status, paidAt: status === "paid" ? new Date() : null } }
      );
    }

    return serializeBill(bill);
  });
}
