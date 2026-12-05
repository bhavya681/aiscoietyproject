import { connectDB } from "@/app/lib/mongodb";
import FinancialPeriod from "@/app/models/FinancialPeriod";
import Society from "@/app/models/Society";
import { writeAuditLog } from "@/app/lib/audit";
import { billingPeriodFromDate, financialYearForPeriod, parseBillingPeriod } from "@/app/lib/billingRules";
import mongoose from "mongoose";

export const SYSTEM_ACTOR_ID = "000000000000000000000000";

export interface LockResult {
  lockedCount: number;
  createdCount: number;
  errors: string[];
}

function periodBounds(billingPeriod: string): { periodStart: Date; periodEnd: Date; month: number; financialYear: string } {
  const parts = parseBillingPeriod(billingPeriod);
  if (!parts) {
    throw new RangeError("Invalid billing period.");
  }
  const periodStart = new Date(Date.UTC(parts.year, parts.month - 1, 1, 0, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(parts.year, parts.month, 0, 23, 59, 59, 999));
  return {
    periodStart,
    periodEnd,
    month: parts.month,
    financialYear: financialYearForPeriod(billingPeriod),
  };
}

export async function ensureFinancialPeriod(
  societyId: string,
  billingPeriod: string
): Promise<void> {
  await connectDB();
  const { periodStart, periodEnd, month, financialYear } = periodBounds(billingPeriod);

  try {
    await FinancialPeriod.updateOne(
      { societyId, financialYear, month },
      {
        $setOnInsert: {
          societyId,
          financialYear,
          month,
          periodStart,
          periodEnd,
          status: "open",
          lockedAt: null,
          lockedBy: null,
          lockReason: "",
        },
      },
      { upsert: true }
    );
  } catch (error) {
    // Concurrent upsert can throw duplicate key; the period already exists.
    if (!(error && typeof error === "object" && (error as { code?: number }).code === 11000)) {
      throw error;
    }
  }
}

export async function ensureFinancialPeriodsExist(societyId: string, upToDate: Date = new Date()): Promise<number> {
  await connectDB();

  const society = await Society.findById(societyId).select("createdAt").lean();
  if (!society) return 0;

  const start = new Date(society.createdAt ?? upToDate);
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);

  const end = new Date(Date.UTC(upToDate.getUTCFullYear(), upToDate.getUTCMonth(), 1));
  let created = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const period = billingPeriodFromDate(cursor);
    await ensureFinancialPeriod(societyId, period);
    created += 1;
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return created;
}

export async function isPeriodLocked(societyId: string, billingPeriod: string): Promise<boolean> {
  await connectDB();
  const parts = parseBillingPeriod(billingPeriod);
  if (!parts) return false;
  const financialYear = financialYearForPeriod(billingPeriod);

  await ensureFinancialPeriod(societyId, billingPeriod);

  const period = await FinancialPeriod.findOne({
    societyId,
    financialYear,
    month: parts.month,
  })
    .select("status")
    .lean();

  return period?.status === "locked";
}

export async function getFinancialPeriod(societyId: string, billingPeriod: string) {
  await connectDB();
  const parts = parseBillingPeriod(billingPeriod);
  if (!parts) return null;
  const financialYear = financialYearForPeriod(billingPeriod);
  await ensureFinancialPeriod(societyId, billingPeriod);
  return FinancialPeriod.findOne({ societyId, financialYear, month: parts.month }).lean();
}

export async function lockExpiredFinancialPeriods(options?: {
  societyId?: string;
  now?: Date;
  actorId?: string;
}): Promise<LockResult> {
  await connectDB();
  const now = options?.now ?? new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(now.getFullYear() - 1);

  // Ensure period rows exist so old months are explicit and auditable.
  const societyFilter = options?.societyId ? { _id: options.societyId } : {};
  const societies = await Society.find(societyFilter).select("_id").lean();
  let createdCount = 0;
  for (const society of societies) {
    createdCount += await ensureFinancialPeriodsExist(String(society._id), now);
  }

  const filter: Record<string, unknown> = {
    status: "open",
    periodEnd: { $lt: oneYearAgo },
  };
  if (options?.societyId) filter.societyId = options.societyId;

  const periodsToLock = await FinancialPeriod.find(filter).lean();
  const result: LockResult = { lockedCount: 0, createdCount, errors: [] };
  const actorId = options?.actorId && mongoose.Types.ObjectId.isValid(options.actorId)
    ? options.actorId
    : SYSTEM_ACTOR_ID;

  for (const period of periodsToLock) {
    try {
      const updated = await FinancialPeriod.findOneAndUpdate(
        { _id: period._id, status: "open" },
        {
          $set: {
            status: "locked",
            lockedAt: now,
            lockedBy: null,
            lockReason: "Automatic lock: period older than one year",
          },
        },
        { new: true }
      ).lean();

      if (updated) {
        result.lockedCount += 1;
        await writeAuditLog({
          societyId: String(period.societyId),
          actorId,
          action: "financial_period.auto_locked",
          entityType: "FinancialPeriod",
          entityId: String(period._id),
          before: { status: "open", lockedAt: null, lockReason: "" },
          after: {
            status: "locked",
            lockedAt: now.toISOString(),
            lockReason: "Automatic lock: period older than one year",
          },
          reason: "Automatic lock: period older than one year",
        });
      }
    } catch (error) {
      result.errors.push(
        `Failed to lock period ${String(period._id)}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  return result;
}
