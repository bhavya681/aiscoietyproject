import { randomBytes } from "node:crypto";
import { Types } from "mongoose";

import { runInTransaction } from "@/app/lib/dbTransaction";
import { financialYearForPeriod, isValidBillingPeriod } from "@/app/lib/billingRules";
import { paiseToRupees } from "@/app/lib/money";
import { resolveMaintenanceConfiguration } from "@/app/lib/maintenanceConfiguration";
import { resolvePricingForFlatDocument } from "@/app/lib/maintenancePricingService";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";
import MaintenancePricingPlan from "@/app/models/MaintenancePricingPlan";
import Society from "@/app/models/Society";

function buildBillNumber(slug: string, period: string) {
  return `BILL-${slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "SOCIETY"}-${period.replace("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export type GenerateFlatBillsInput = {
  societyId: string;
  billingPeriod: string;
  dueDate: Date;
  creatorId: string;
  reason: string;
  fallbackPaise?: number;
  flatIds?: string[];
  pricingPlanId?: string;
  usePricing?: boolean;
  requestId?: string;
};

export type GeneratedFlatBill = {
  billId: string;
  flatId: string;
  flat: string;
  amountPaise: number;
  userId: string;
  pricing: Record<string, unknown> | null;
};

export type GenerateFlatBillsResult = {
  created: GeneratedFlatBill[];
  skipped: string[];
};

function buildPricingSnapshot(
  pricing: Awaited<ReturnType<typeof resolvePricingForFlatDocument>>,
  flat: InstanceType<typeof Flat>,
  association: InstanceType<typeof FlatMemberAssociation>,
) {
  if (!pricing) return null;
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
      flatId: String(flat._id),
      flatNumber: flat.number,
      associationId: String(association._id),
    },
  };
}

/** Shared by manual and scheduled generation to keep rate and idempotency rules identical. */
export async function generateFlatBills(input: GenerateFlatBillsInput): Promise<GenerateFlatBillsResult> {
  if (!isValidBillingPeriod(input.billingPeriod)) throw new RangeError("Billing period must use YYYY-MM.");
  if (Number.isNaN(input.dueDate.getTime())) throw new RangeError("Due date is invalid.");
  if (!input.reason.trim()) throw new RangeError("Reason is required for bill generation.");

  const society = await Society.findById(input.societyId).select("slug monthlyMaintenance").lean();
  if (!society) throw new Error("Society not found.");

  const selected = input.flatIds ?? [];
  const rows = await FlatMemberAssociation.find({
    societyId: input.societyId,
    status: "approved",
    ...(selected.length ? { flatId: { $in: selected } } : {}),
  }).sort({ isPrimary: -1, createdAt: 1 }).lean();

  const pricingPlan = input.pricingPlanId
    ? await MaintenancePricingPlan.findOne({ _id: input.pricingPlanId, societyId: input.societyId, status: "active" }).lean()
    : await MaintenancePricingPlan.findOne({ societyId: input.societyId, status: "active" }).sort({ updatedAt: -1 }).lean();
  const pricingEnabled = input.usePricing !== false && Boolean(pricingPlan);

  const byFlat = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const key = String(row.flatId);
    if (!byFlat.has(key) || row.isPrimary) byFlat.set(key, row);
  }

  const flatIds = [...byFlat.keys()];
  const flats = await Flat.find({ societyId: input.societyId, _id: { $in: flatIds } }).lean();
  const flatMap = new Map(flats.map((flat) => [String(flat._id), flat]));

  const result = await runInTransaction(async (session) => {
    const created: GeneratedFlatBill[] = [];
    const skipped: string[] = [];
    let pricingVersion: number | null = null;

    for (const flatId of flatIds) {
      const flat = flatMap.get(flatId);
      const association = byFlat.get(flatId);
      if (!flat || !association) continue;

      if (await Bill.exists({ societyId: input.societyId, flatId, billingPeriod: input.billingPeriod }).session(session ?? null)) {
        skipped.push(`${flat.number} (already billed for ${input.billingPeriod})`);
        continue;
      }

      const flatConfiguration = await resolveMaintenanceConfiguration({
        societyId: input.societyId,
        flatId,
        wingId: String(flat.wingId),
        buildingId: String(flat.buildingId),
        bhkType: flat.bhkType,
        carpetAreaSqft: flat.carpetArea ?? null,
        builtupAreaSqft: flat.builtupArea ?? null,
        parkingAvailable: Boolean(flat.parkingAvailable),
        parkingSlots: Number(flat.parkingSlots ?? 0),
        occupancyStatus: flat.occupancyStatus,
        onDate: input.dueDate,
      });

      let amountPaise: number;
      let config: typeof flatConfiguration = null;
      let pricing: Awaited<ReturnType<typeof resolvePricingForFlatDocument>> = null;
      let snapshot: ReturnType<typeof buildPricingSnapshot> = null;

      if (flatConfiguration?.scope === "flat") {
        config = flatConfiguration;
        amountPaise = flatConfiguration.amountPaise;
        if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
          skipped.push(`${flat.number} (flat maintenance rate or area is missing)`);
          continue;
        }
      } else if (pricingEnabled) {
        pricing = await resolvePricingForFlatDocument(input.societyId, flat, input.dueDate);
        if (!pricing) {
          skipped.push(`${flat.number} (no active pricing plan)`);
          continue;
        }
        if (pricing.calculation.status === "no_match") {
          skipped.push(`${flat.number} (no matching pricing rule)`);
          continue;
        }
        amountPaise = pricing.calculation.totalPaise;
        pricingVersion = pricing.versionNumber;
        snapshot = buildPricingSnapshot(pricing, flat, association);
      } else {
        config = flatConfiguration;
        amountPaise = config?.amountPaise ?? input.fallbackPaise ?? Math.round(Number(society.monthlyMaintenance ?? 0) * 100);
        if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
          skipped.push(`${flat.number} (no maintenance rate)`);
          continue;
        }
      }

      const [bill] = await Bill.create([{
        societyId: input.societyId,
        userId: association.userId,
        associationId: association._id,
        flatId: flat._id,
        flat: flat.number,
        billNumber: buildBillNumber(society.slug ?? "society", input.billingPeriod),
        billingPeriod: input.billingPeriod,
        financialYear: financialYearForPeriod(input.billingPeriod),
        dueDate: input.dueDate,
        principalPaise: amountPaise,
        paidPrincipalPaise: 0,
        outstandingPrincipalPaise: amountPaise,
        interestPaise: 0,
        paidInterestPaise: 0,
        waivedInterestPaise: 0,
        penaltyPaise: 0,
        paidPenaltyPaise: 0,
        waivedPenaltyPaise: 0,
        totalPayablePaise: amountPaise,
        outstandingPaise: amountPaise,
        status: "issued",
        paymentStatus: "unpaid",
        createdBy: input.creatorId,
        source: "bulk",
        reason: input.reason,
        pricingPlanId: pricing?.planId ?? null,
        pricingVersionId: pricing?.versionId ?? null,
        pricingVersion: pricing?.versionNumber ?? null,
        pricingStatus: pricing?.calculation.status ?? null,
        pricingCalculatedAt: pricing ? new Date(pricing.calculation.calculationDate) : null,
        pricingMatchedRuleIds: pricing ? pricing.calculation.matchedRuleIds.map((ruleId) => new Types.ObjectId(ruleId)) : [],
        pricingSnapshot: snapshot,
        metadata: { rateConfigurationId: config?._id ?? null, rateSnapshotPaise: amountPaise, pricing: snapshot },
      }], { session: session ?? undefined });

      await Maintenance.create([{
        userId: association.userId,
        societyId: input.societyId,
        billId: bill._id,
        flatId: flat._id,
        associationId: association._id,
        billingPeriod: input.billingPeriod,
        rateConfigurationId: config?._id ?? null,
        rateSnapshotPaise: amountPaise,
        monthlyAmount: paiseToRupees(amountPaise),
        pendingAmount: paiseToRupees(amountPaise),
        dueDate: input.dueDate,
        status: "pending",
        pricingPlanId: pricing?.planId ?? null,
        pricingVersionId: pricing?.versionId ?? null,
        pricingVersion: pricing?.versionNumber ?? null,
        pricingCalculatedAt: pricing ? new Date(pricing.calculation.calculationDate) : null,
        pricingSnapshot: snapshot,
      }], { session: session ?? undefined });

      created.push({
        billId: String(bill._id),
        flatId,
        flat: flat.number,
        amountPaise,
        userId: String(association.userId),
        pricing: pricing ? { planId: pricing.planId, versionId: pricing.versionId, versionNumber: pricing.versionNumber, status: pricing.calculation.status, appliedRuleId: pricing.calculation.appliedRuleId, totalPaise: pricing.calculation.totalPaise, warnings: pricing.calculation.warnings } : null,
      });
    }

    await writeAuditLog({
      societyId: input.societyId,
      actorId: input.creatorId,
      action: "flat_bills.generated",
      entityType: "BillBatch",
      entityId: input.billingPeriod,
      after: { count: created.length, skipped, billingPeriod: input.billingPeriod, usesPricing: pricingEnabled, pricingPlanId: pricingPlan?._id ? String(pricingPlan._id) : null, pricingVersion },
      requestId: input.requestId,
    }, session);

    return { created, skipped };
  });

  for (const bill of result.created) {
    await notifyUserBestEffort({
      userId: bill.userId,
      societyId: input.societyId,
      type: "bill.generated",
      title: "Maintenance bill issued",
      message: `Your maintenance bill for Flat ${bill.flat} (${input.billingPeriod}) of ₹${(bill.amountPaise / 100).toLocaleString("en-IN")} is due on ${input.dueDate.toISOString().slice(0, 10)}.`,
      metadata: { billId: bill.billId, flatId: bill.flatId, billingPeriod: input.billingPeriod, link: `/maintenance/invoice/${bill.billId}` },
      idempotencyKey: `bill-generated:${bill.billId}:${bill.userId}`,
    }).catch(() => undefined);
  }

  return result;
}
