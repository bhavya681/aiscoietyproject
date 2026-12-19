import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { financialYearForPeriod, isValidBillingPeriod } from "@/app/lib/billingRules";
import { rupeesToPaise, paiseToRupees } from "@/app/lib/money";
import { resolveMaintenanceConfiguration } from "@/app/lib/maintenanceConfiguration";
import { resolvePricingForFlatDocument } from "@/app/lib/maintenancePricingService";
import type { PricingPlanConfig } from "@/app/lib/maintenancePricing";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Flat from "@/app/models/Flat";
import Society from "@/app/models/Society";
import MaintenancePricingPlan from "@/app/models/MaintenancePricingPlan";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";

function buildPricingSnapshot(
  pricing: Awaited<ReturnType<typeof resolvePricingForFlatDocument>>,
  flat: InstanceType<typeof Flat>,
  association: InstanceType<typeof FlatMemberAssociation>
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

function billNumber(slug: string, period: string) {
  return `BILL-${slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "SOCIETY"}-${period.replace("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

/** Generates one immutable bill and maintenance obligation per approved flat. */
export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const period = typeof body?.billingPeriod === "string" ? body.billingPeriod : "";
  if (!isValidBillingPeriod(period)) return apiError("Billing period must use YYYY-MM.", 400);
  const dueDate = typeof body?.dueDate === "string" ? new Date(body.dueDate) : new Date();
  if (Number.isNaN(dueDate.getTime())) return apiError("Due date is invalid.", 400);
  const reason = typeof body?.reason === "string" && body.reason.trim() ? body.reason.trim() : `Maintenance for ${period}`;
  const fallbackPaise = body?.amount !== undefined ? (() => { try { return rupeesToPaise(body.amount as number | string); } catch { return null; } })() : null;
  const selected = Array.isArray(body?.flatIds) ? body.flatIds.filter((id): id is string => typeof id === "string") : [];
  const [society, rows] = await Promise.all([
    Society.findById(gate.context.societyId).select("slug monthlyMaintenance").lean(),
    FlatMemberAssociation.find({ societyId: gate.context.societyId, status: "approved", ...(selected.length ? { flatId: { $in: selected } } : {}) }).sort({ isPrimary: -1, createdAt: 1 }).lean(),
  ]);
  if (!society) return apiError("Society not found.", 404);
  const pricingPlan = body?.pricingPlanId
    ? await MaintenancePricingPlan.findOne({
        _id: body.pricingPlanId,
        societyId: gate.context.societyId,
        status: "active",
      }).lean()
    : await MaintenancePricingPlan.findOne({ societyId: gate.context.societyId, status: "active" })
        .sort({ updatedAt: -1 })
        .lean();
  const pricingEnabled = body?.usePricing !== false && Boolean(pricingPlan);
  const byFlat = new Map<string, typeof rows[number]>();
  for (const row of rows) if (!byFlat.has(String(row.flatId)) || row.isPrimary) byFlat.set(String(row.flatId), row);
  const flatIds = [...byFlat.keys()];
  const flats = await Flat.find({ societyId: gate.context.societyId, _id: { $in: flatIds } }).lean();
  const flatMap = new Map(flats.map((flat) => [String(flat._id), flat]));
  const result = await runInTransaction(async (session) => {
    const created: unknown[] = [];
    const skipped: string[] = [];
    let pricingVersion: number | null = null;
    for (const flatId of flatIds) {
      const flat = flatMap.get(flatId); const association = byFlat.get(flatId);
      if (!flat || !association) continue;
      if (await Bill.exists({ societyId: gate.context.societyId, flatId, billingPeriod: period }).session(session ?? null)) { skipped.push(flat.number); continue; }

      let amountPaise: number;
      let config = null;
      let pricing = null;
      let snapshot = null;

      const flatConfiguration = await resolveMaintenanceConfiguration({
        societyId: gate.context.societyId,
        flatId,
        wingId: String(flat.wingId),
        buildingId: String(flat.buildingId),
        bhkType: flat.bhkType,
        carpetAreaSqft: flat.carpetArea ?? null,
        builtupAreaSqft: flat.builtupArea ?? null,
        parkingAvailable: Boolean(flat.parkingAvailable),
        parkingSlots: Number(flat.parkingSlots ?? 0),
        occupancyStatus: flat.occupancyStatus,
        onDate: dueDate,
      });

      // An explicit flat-level configuration is the most specific choice and
      // must win over a society-wide pricing plan. This allows an admin to set
      // one exceptional flat without changing every other flat.
      if (flatConfiguration?.scope === "flat") {
        config = flatConfiguration;
        amountPaise = flatConfiguration.amountPaise;
        if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
          skipped.push(`${flat.number} (flat maintenance rate or area is missing)`);
          continue;
        }
      } else if (pricingEnabled) {
        const resolution = await resolvePricingForFlatDocument(gate.context.societyId, flat, dueDate);
        if (!resolution) { skipped.push(`${flat.number} (no active pricing plan)`); continue; }
        if (resolution.calculation.status === "no_match") { skipped.push(`${flat.number} (no matching pricing rule)`); continue; }
        amountPaise = resolution.calculation.totalPaise;
        pricing = resolution;
        pricingVersion = resolution.versionNumber;
        snapshot = buildPricingSnapshot(resolution, flat, association);
      } else {
        config = flatConfiguration;
        amountPaise = config?.amountPaise ?? fallbackPaise ?? (society.monthlyMaintenance ?? 0) * 100;
        if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) { skipped.push(`${flat.number} (no rate)`); continue; }
      }

      const [bill] = await Bill.create([{ societyId: gate.context.societyId, userId: association.userId, associationId: association._id, flatId: flat._id, flat: flat.number, billNumber: billNumber(society.slug, period), billingPeriod: period, financialYear: financialYearForPeriod(period), dueDate, principalPaise: amountPaise, paidPrincipalPaise: 0, outstandingPrincipalPaise: amountPaise, interestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0, penaltyPaise: 0, paidPenaltyPaise: 0, waivedPenaltyPaise: 0, totalPayablePaise: amountPaise, outstandingPaise: amountPaise, status: "issued", paymentStatus: "unpaid", createdBy: gate.context.auth.userId, source: "bulk", reason, pricingPlanId: pricing?.planId ?? null, pricingVersionId: pricing?.versionId ?? null, pricingVersion: pricing?.versionNumber ?? null, pricingStatus: pricing?.calculation.status ?? null, pricingCalculatedAt: pricing ? new Date(pricing.calculation.calculationDate) : null, pricingMatchedRuleIds: pricing ? pricing.calculation.matchedRuleIds.map((ruleId) => new Types.ObjectId(ruleId)) : [], pricingSnapshot: snapshot, metadata: { rateConfigurationId: config?._id ?? null, rateSnapshotPaise: amountPaise, pricing: snapshot } }], { session: session ?? undefined });
      await Maintenance.create([{ userId: association.userId, societyId: gate.context.societyId, billId: bill._id, flatId: flat._id, associationId: association._id, billingPeriod: period, rateConfigurationId: config?._id ?? null, rateSnapshotPaise: amountPaise, monthlyAmount: paiseToRupees(amountPaise), pendingAmount: paiseToRupees(amountPaise), dueDate, status: "pending", pricingPlanId: pricing?.planId ?? null, pricingVersionId: pricing?.versionId ?? null, pricingVersion: pricing?.versionNumber ?? null, pricingCalculatedAt: pricing ? new Date(pricing.calculation.calculationDate) : null, pricingSnapshot: snapshot }], { session: session ?? undefined });
      created.push({ billId: String(bill._id), flatId, flat: flat.number, amountPaise, userId: String(association.userId), pricing: pricing ? { planId: pricing.planId, versionId: pricing.versionId, versionNumber: pricing.versionNumber, status: pricing.calculation.status, appliedRuleId: pricing.calculation.appliedRuleId, totalPaise: pricing.calculation.totalPaise, warnings: pricing.calculation.warnings } : null });
    }
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "flat_bills.generated", entityType: "BillBatch", entityId: period, after: { count: created.length, skipped, billingPeriod: period, usesPricing: pricingEnabled, pricingPlanId: pricingPlan?._id ? String(pricingPlan._id) : null, pricingVersion } }, session);
    return { created, skipped };
  });
  // Notify every resident whose bill was sent; clicking it opens their invoice.
  for (const bill of result.created as Array<{ billId: string; flatId: string; flat: string; amountPaise: number; userId: string }>) {
    await notifyUserBestEffort({
      userId: bill.userId,
      societyId: gate.context.societyId,
      type: "bill.generated",
      title: "Maintenance bill issued",
      message: `Your maintenance bill for Flat ${bill.flat} (${period}) of ₹${(bill.amountPaise / 100).toLocaleString("en-IN")} is due on ${dueDate.toISOString().slice(0, 10)}.`,
      metadata: { billId: bill.billId, flatId: bill.flatId, billingPeriod: period, link: `/maintenance/invoice/${bill.billId}` },
      idempotencyKey: `bill-generated:${bill.billId}:${bill.userId}`,
    }).catch(() => undefined);
  }
  return apiSuccess(result, "Flat-level maintenance bills generated.", 201);
}
