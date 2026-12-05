import type { ClientSession } from "mongoose";

import { writeAuditLog } from "@/app/lib/audit";
import { billPipelineUpdate, syncBillMirror } from "@/app/lib/billIntegrity";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { normalizeLegacyAmountToPaise } from "@/app/lib/legacyMoney";
import { paiseToRupees } from "@/app/lib/money";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import { billingPeriodFromDate } from "@/app/lib/billingRules";
import Bill from "@/app/models/Bill";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestConfig from "@/app/models/InterestConfig";
import InterestWaiver from "@/app/models/InterestWaiver";
import Maintenance from "@/app/models/Maintenance";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";
import Society from "@/app/models/Society";

import type {
  AllocationSnapshot,
  BillSnapshot,
  CalculationSnapshot,
  ConfigSnapshot,
  InterestRepository,
  NewCalculation,
  NewConfig,
  NewWaiver,
  AuditEvent,
  PaymentSnapshot,
  ReversalMark,
  WaiverSnapshot,
} from "./interestEngine.ts";
import type { InterestConfigSnapshot } from "./interestMath.ts";

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: number }).code === 11000
  );
}

function stringId(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function isoDate(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value === "string" && value.length >= 10) {
    return value.slice(0, 10);
  }

  return "";
}

function numberValue(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

async function checkPeriodLock(societyId: string, billId: string): Promise<boolean> {
  const bill = await Bill.findOne({ _id: billId, societyId }).select("billingPeriod").lean();
  if (!bill) return false;
  return isPeriodLocked(societyId, bill.billingPeriod);
}

function billSnapshot(row: Record<string, unknown>): BillSnapshot {
  return {
    id: stringId(row._id),
    societyId: stringId(row.societyId),
    userId: stringId(row.userId),
    principalPaise: numberValue(row.principalPaise),
    paidPrincipalPaise: numberValue(row.paidPrincipalPaise),
    outstandingPrincipalPaise: numberValue(row.outstandingPrincipalPaise),
    interestPaise: numberValue(row.interestPaise),
    paidInterestPaise: numberValue(row.paidInterestPaise),
    waivedInterestPaise: numberValue(row.waivedInterestPaise),
    dueDate: isoDate(row.dueDate),
    issueDate: isoDate(row.issueDate),
    billingPeriod: String(row.billingPeriod ?? ""),
    status: String(row.status ?? ""),
    paymentStatus: String(row.paymentStatus ?? ""),
  };
}

function configSnapshot(row: Record<string, unknown>): ConfigSnapshot {
  return {
    id: stringId(row._id),
    societyId: stringId(row.societyId),
    version: numberValue(row.version),
    effectiveFrom: String(row.effectiveFrom ?? ""),
    effectiveTo: row.effectiveTo ? String(row.effectiveTo) : null,
    annualRateBasisPoints: numberValue(row.annualRateBasisPoints),
    gracePeriodDays: numberValue(row.gracePeriodDays),
    dayCountConvention: String(row.dayCountConvention) as InterestConfigSnapshot["dayCountConvention"],
    roundingPolicy: String(row.roundingPolicy) as InterestConfigSnapshot["roundingPolicy"],
  };
}

function allocationSnapshot(row: Record<string, unknown>): AllocationSnapshot {
  return {
    id: stringId(row._id),
    billId: stringId(row.billId),
    paymentId: stringId(row.paymentId),
    userId: stringId(row.userId),
    societyId: stringId(row.societyId),
    principalPaise: numberValue(row.principalPaise),
    interestPaise: numberValue(row.interestPaise),
    penaltyPaise: numberValue(row.penaltyPaise),
    totalPaise: numberValue(row.totalPaise),
    allocationDate: isoDate(row.allocationDate),
    reversedAt: row.reversedAt instanceof Date ? row.reversedAt : null,
    reversalReference: String(row.reversalReference ?? ""),
  };
}

function paymentSnapshot(row: Record<string, unknown>): PaymentSnapshot {
  return {
    id: stringId(row._id),
    societyId: stringId(row.societyId),
    maintenanceId: row.maintenanceId ? stringId(row.maintenanceId) : null,
    billId: row.billId ? stringId(row.billId) : null,
    amountPaise: numberValue(row.amountPaise),
    status: String(row.status ?? ""),
    reversedAt: row.reversedAt instanceof Date ? row.reversedAt : null,
    reversalReference: String(row.reversalReference ?? ""),
  };
}

function calculationSnapshot(
  row: Record<string, unknown>
): CalculationSnapshot {
  return {
    id: stringId(row._id),
    societyId: stringId(row.societyId),
    billId: stringId(row.billId),
    userId: stringId(row.userId),
    calculationReference: String(row.calculationReference ?? ""),
    idempotencyKey: String(row.idempotencyKey ?? ""),
    status: row.status === "superseded" ? "superseded" : "active",
    periodStart: row.periodStart ? String(row.periodStart) : null,
    periodEnd: String(row.periodEnd ?? ""),
    asOfDate: String(row.asOfDate ?? ""),
    openingPrincipalPaise: numberValue(row.openingPrincipalPaise),
    principalReductionPaise: numberValue(row.principalReductionPaise),
    closingPrincipalPaise: numberValue(row.closingPrincipalPaise),
    annualRateBasisPoints: row.annualRateBasisPoints as number | string,
    dayCountConvention: String(row.dayCountConvention ?? ""),
    roundingPolicy: String(row.roundingPolicy ?? ""),
    configVersions: Array.isArray(row.configVersions)
      ? row.configVersions.map(numberValue)
      : [],
    configSnapshots: Array.isArray(row.configSnapshots)
      ? (row.configSnapshots as InterestConfigSnapshot[])
      : [],
    principalReductions: Array.isArray(row.principalReductions)
      ? (row.principalReductions as CalculationSnapshot["principalReductions"])
      : [],
    segments: Array.isArray(row.segments)
      ? (row.segments as CalculationSnapshot["segments"])
      : [],
    days: numberValue(row.days),
    interestPaise: numberValue(row.interestPaise),
    formulaVersion: String(row.formulaVersion ?? ""),
    supersedesId: row.supersedesId ? stringId(row.supersedesId) : null,
    supersededById: row.supersededById ? stringId(row.supersededById) : null,
    actorId: stringId(row.actorId),
    reason: String(row.reason ?? ""),
    requestId: String(row.requestId ?? ""),
    calculationTimestamp: row.calculationTimestamp instanceof Date
      ? row.calculationTimestamp
      : new Date(0),
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(0),
  };
}

function waiverSnapshot(row: Record<string, unknown>): WaiverSnapshot {
  return {
    id: stringId(row._id),
    societyId: stringId(row.societyId),
    billId: stringId(row.billId),
    userId: stringId(row.userId),
    calculationId: row.calculationId ? stringId(row.calculationId) : null,
    amountPaise: numberValue(row.amountPaise),
    reason: String(row.reason ?? ""),
    waiverReference: String(row.waiverReference ?? ""),
    actorId: stringId(row.actorId),
    requestId: String(row.requestId ?? ""),
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(0),
  };
}

function reversalFields(mark: ReversalMark) {
  return {
    reversedAt: mark.reversedAt,
    reversalReason: mark.reason,
    reversedBy: mark.actorId,
    reversalReference: mark.reversalReference,
  };
}

function repoFor(session: ClientSession | null): InterestRepository {
  const scoped = <T>(query: T): T =>
    session ? (query as { session(value: ClientSession): T }).session(session) : query;

  return {
    async transaction<T>(work: (tx: InterestRepository) => Promise<T>) {
      return runInTransaction((active) => work(repoFor(active)));
    },

    async findSociety(societyId) {
      if (!/^[0-9a-fA-F]{24}$/.test(societyId)) {
        return null;
      }

      const exists = await scoped(Society.exists({ _id: societyId }));

      return exists ? { id: societyId } : null;
    },

    async findBill(societyId, billId) {
      if (!/^[0-9a-fA-F]{24}$/.test(billId)) {
        return null;
      }

      const row = (await scoped(
        Bill.findOne({ _id: billId, societyId }).lean()
      )) as Record<string, unknown> | null;

      return row ? billSnapshot(row) : null;
    },

    async findConfigs(societyId) {
      const rows = (await scoped(
        InterestConfig.find({ societyId }).lean()
      )) as Record<string, unknown>[];

      return rows.map(configSnapshot);
    },

    async insertConfig(config: NewConfig) {
      try {
        const rows = (await InterestConfig.create([config as never], {
          session: session ?? undefined,
        })) as unknown as Record<string, unknown>[];

        return configSnapshot(rows[0]);
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          return null;
        }

        throw error;
      }
    },

    async closeConfigVersion(societyId, version, effectiveTo) {
      const row = (await scoped(
        InterestConfig.findOneAndUpdate(
          { societyId, version, effectiveTo: null },
          { $set: { effectiveTo } },
          { new: true, updatePipeline: true }
        ).lean()
      )) as Record<string, unknown> | null;

      return row ? configSnapshot(row) : null;
    },

    async findAllocations(societyId, billId, asOfDate) {
      const rows = (await scoped(
        PaymentAllocation.find({
          societyId,
          billId,
          allocationDate: { $lt: new Date(`${asOfDate}T00:00:00.000Z`) },
        }).lean()
      )) as Record<string, unknown>[];

      return rows.map(allocationSnapshot);
    },

    async findAllocation(societyId, allocationId) {
      if (!/^[0-9a-fA-F]{24}$/.test(allocationId)) {
        return null;
      }

      const row = (await scoped(
        PaymentAllocation.findOne({ _id: allocationId, societyId }).lean()
      )) as Record<string, unknown> | null;

      return row ? allocationSnapshot(row) : null;
    },

    async findPayment(societyId, paymentId) {
      if (!/^[0-9a-fA-F]{24}$/.test(paymentId)) {
        return null;
      }

      const row = (await scoped(
        Payment.findOne({ _id: paymentId, societyId }).lean()
      )) as Record<string, unknown> | null;

      return row ? paymentSnapshot(row) : null;
    },

    async findCalculations(societyId, billId) {
      const filter: Record<string, unknown> = { societyId };

      if (billId) {
        filter.billId = billId;
      }

      const rows = (await scoped(
        InterestCalculation.find(filter).lean()
      )) as Record<string, unknown>[];

      return rows.map(calculationSnapshot);
    },

    async findCalculation(societyId, billId, calculationId) {
      if (!/^[0-9a-fA-F]{24}$/.test(calculationId)) {
        return null;
      }

      const row = (await scoped(
        InterestCalculation.findOne({
          _id: calculationId,
          societyId,
          billId,
        }).lean()
      )) as Record<string, unknown> | null;

      return row ? calculationSnapshot(row) : null;
    },

    async insertCalculation(calculation: NewCalculation) {
      const locked = await checkPeriodLock(calculation.societyId, calculation.billId);
      if (locked) {
        throw new Error("Cannot calculate interest for locked financial period. Contact platform administrator.");
      }
      try {
        const rows = (await InterestCalculation.create([calculation as never], {
          session: session ?? undefined,
        })) as unknown as Record<string, unknown>[];

        return calculationSnapshot(rows[0]);
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          return null;
        }

        throw error;
      }
    },

    async markCalculationsSuperseded(ids, supersededById, at) {
      await scoped(
        InterestCalculation.updateMany(
          { _id: { $in: ids }, status: "active" },
          { $set: { status: "superseded", supersededById, updatedAt: at } }
        )
      );
    },

    async applyInterestDelta(
      societyId,
      billId,
      deltaPaise,
      expectedInterestPaise,
      committedFloorPaise
    ) {
      const locked = await checkPeriodLock(societyId, billId);
      if (locked) {
        throw new Error("Cannot modify interest for locked financial period. Contact platform administrator.");
      }
      const row = (await scoped(
        Bill.findOneAndUpdate(
          {
            _id: billId,
            societyId,
            interestPaise: expectedInterestPaise,
            $expr: {
              $gte: [
                { $add: ["$interestPaise", deltaPaise] },
                {
                  $max: [
                    { $add: ["$paidInterestPaise", "$waivedInterestPaise"] },
                    committedFloorPaise,
                  ],
                },
              ],
            },
          },
          billPipelineUpdate({ interestPaise: deltaPaise }) as never,
          { new: true, updatePipeline: true }
        ).lean()
      )) as Record<string, unknown> | null;

      if (row && session) {
        await syncBillMirror(societyId, billId, session);
      }

      return row ? billSnapshot(row) : null;
    },

    async findWaivers(societyId, billId) {
      const filter: Record<string, unknown> = { societyId };

      if (billId) {
        filter.billId = billId;
      }

      const rows = (await scoped(
        InterestWaiver.find(filter).lean()
      )) as Record<string, unknown>[];

      return rows.map(waiverSnapshot);
    },

    async insertWaiver(waiver: NewWaiver) {
      const locked = await checkPeriodLock(waiver.societyId, waiver.billId);
      if (locked) {
        throw new Error("Cannot waive interest for locked financial period. Contact platform administrator.");
      }
      try {
        const rows = (await InterestWaiver.create([waiver as never], {
          session: session ?? undefined,
        })) as unknown as Record<string, unknown>[];

        return waiverSnapshot(rows[0]);
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          return null;
        }

        throw error;
      }
    },

    async applyWaiverDelta(
      societyId,
      billId,
      amountPaise,
      expectedInterestPaise
    ) {
      const locked = await checkPeriodLock(societyId, billId);
      if (locked) {
        throw new Error("Cannot modify waiver for locked financial period. Contact platform administrator.");
      }
      const row = (await scoped(
        Bill.findOneAndUpdate(
          {
            _id: billId,
            societyId,
            interestPaise: expectedInterestPaise,
            $expr: {
              $gte: [
                {
                  $subtract: [
                    "$interestPaise",
                    { $add: ["$paidInterestPaise", "$waivedInterestPaise"] },
                  ],
                },
                amountPaise,
              ],
            },
          },
          billPipelineUpdate({ waivedInterestPaise: amountPaise }) as never,
          { new: true, updatePipeline: true }
        ).lean()
      )) as Record<string, unknown> | null;

      if (row && session) {
        await syncBillMirror(societyId, billId, session);
      }

      return row ? billSnapshot(row) : null;
    },

    async markAllocationReversed(societyId, allocationId, mark) {
      const allocation = await scoped(
        PaymentAllocation.findOne({ _id: allocationId, societyId }).select("billId").lean()
      );
      if (allocation) {
        const locked = await checkPeriodLock(societyId, allocation.billId);
        if (locked) {
          throw new Error("Cannot reverse payment for locked financial period. Contact platform administrator.");
        }
      }
      const result = await scoped(
        PaymentAllocation.updateOne(
          {
            _id: allocationId,
            societyId,
            reversedAt: null,
            reversalReference: { $in: [null, ""] },
          },
          { $set: reversalFields(mark) }
        )
      );

      return result.modifiedCount === 1;
    },

    async markPaymentReversed(societyId, paymentId, mark) {
      const payment = await scoped(
        Payment.findOne({ _id: paymentId, societyId }).select("billId").lean()
      );
      if (payment?.billId) {
        const locked = await checkPeriodLock(societyId, payment.billId);
        if (locked) {
          throw new Error("Cannot reverse payment for locked financial period. Contact platform administrator.");
        }
      }
      const result = await scoped(
        Payment.updateOne(
          {
            _id: paymentId,
            societyId,
            status: "success",
            reversedAt: null,
            reversalReference: { $in: [null, ""] },
          },
          { $set: { ...reversalFields(mark), status: "reversed" } }
        )
      );

      return result.modifiedCount === 1;
    },

    async restoreBillBalances(
      societyId,
      billId,
      {
        principalPaise,
        interestPaise,
        penaltyPaise,
        expectedPaidPrincipalPaise,
        expectedPaidInterestPaise,
        expectedPaidPenaltyPaise,
      }
    ) {
      const locked = await checkPeriodLock(societyId, billId);
      if (locked) {
        throw new Error("Cannot restore bill balances for locked financial period. Contact platform administrator.");
      }
      const row = (await scoped(
        Bill.findOneAndUpdate(
          {
            _id: billId,
            societyId,
            paidPrincipalPaise: expectedPaidPrincipalPaise,
            paidInterestPaise: expectedPaidInterestPaise,
            $expr: {
              $and: [
                { $gte: ["$paidPrincipalPaise", principalPaise] },
                { $gte: ["$paidInterestPaise", interestPaise] },
                { $gte: [{ $ifNull: ["$paidPenaltyPaise", 0] }, penaltyPaise] },
              ],
            },
          },
          billPipelineUpdate(
            {
              paidPrincipalPaise: -principalPaise,
              outstandingPrincipalPaise: principalPaise,
              paidInterestPaise: -interestPaise,
              paidPenaltyPaise: -penaltyPaise,
            }
          ) as never,
          { new: true, updatePipeline: true }
        ).lean()
      )) as Record<string, unknown> | null;

      if (!row) {
        return null;
      }

      const snapshot = billSnapshot(row);
      const interestDuePaise = Math.max(
        0,
        snapshot.interestPaise -
          snapshot.paidInterestPaise -
          snapshot.waivedInterestPaise
      );
      const penaltyDuePaise = Math.max(
        0,
        numberValue(row.penaltyPaise) - numberValue(row.paidPenaltyPaise) - numberValue(row.waivedPenaltyPaise)
      );
      const settled =
        snapshot.outstandingPrincipalPaise === 0 && interestDuePaise === 0 && penaltyDuePaise === 0;
      const touched =
        snapshot.paidPrincipalPaise > 0 || snapshot.paidInterestPaise > 0 || numberValue(row.paidPenaltyPaise) > 0;

      await scoped(
        Bill.updateOne(
          { _id: billId, societyId },
          {
            $set: {
              status: settled ? "paid" : touched ? "partially_paid" : "issued",
              paymentStatus: settled ? "paid" : touched ? "partial" : "unpaid",
            },
          }
        )
      );

      if (session) {
        await syncBillMirror(societyId, billId, session);
      }

      return snapshot;
    },

    async appendAudit(event: AuditEvent) {
      await writeAuditLog(event, session);
    },

    async restoreMaintenanceBalance(societyId, maintenanceId, totalPaise) {
      const row = (await scoped(
        Maintenance.findOne({ _id: maintenanceId, societyId }).lean()
      )) as Record<string, unknown> | null;

      if (!row) {
        return;
      }

      const restoredPaise =
        normalizeLegacyAmountToPaise(row.pendingAmount) + totalPaise;
      const overdue =
        row.dueDate instanceof Date && row.dueDate.getTime() < Date.now();

      await scoped(
        Maintenance.updateOne(
          { _id: maintenanceId },
          {
            $set: {
              pendingAmount: paiseToRupees(restoredPaise),
              status: overdue ? "overdue" : "pending",
              paidAt: null,
            },
          }
        )
      );
    },
  };
}

export function createMongooseInterestRepository(): InterestRepository {
  const root = repoFor(null);

  return {
    ...root,
    async transaction<T>(work: (tx: InterestRepository) => Promise<T>) {
      return runInTransaction((session) => work(repoFor(session)));
    },
  };
}
