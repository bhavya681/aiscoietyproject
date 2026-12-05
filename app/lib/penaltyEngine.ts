import { createHash } from "node:crypto";

import { dayFromIso } from "@/app/lib/interestMath";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import { billPipelineUpdate, syncBillMirror } from "@/app/lib/billIntegrity";
import { writeAuditLog } from "@/app/lib/audit";
import Bill from "@/app/models/Bill";
import PenaltyConfig from "@/app/models/PenaltyConfig";
import PenaltyCharge from "@/app/models/PenaltyCharge";
import mongoose from "mongoose";

export type PenaltyMode = "fixed" | "percent";

export type PenaltyConfigSnapshot = {
  id: string;
  societyId: string;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  mode: PenaltyMode;
  fixedAmountPaise: number;
  percentBasisPoints: number;
  gracePeriodDays: number;
  description: string;
};

export type PenaltyChargeSnapshot = {
  id: string;
  societyId: string;
  billId: string;
  userId: string;
  configVersion: number;
  status: "active" | "superseded" | "waived" | "adjusted";
  asOfDate: string;
  chargeDate: string;
  principalAtCalculationPaise: number;
  amountPaise: number;
  originalAmountPaise: number;
  waivedAmountPaise: number;
  calculationReference: string;
  reason: string;
  actorId: string;
  requestId: string;
  waivedAt: Date | null;
  waivedBy: string | null;
  waiverReason: string;
  adjustedAt: Date | null;
  adjustedBy: string | null;
  adjustmentReason: string;
  createdAt: Date;
  updatedAt: Date;
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isValidDate(value: string): boolean {
  try { dayFromIso(value); return true; } catch { return false; }
}

function toSnapshot(row: any): PenaltyConfigSnapshot {
  return {
    id: String(row._id),
    societyId: String(row.societyId),
    version: Number(row.version),
    effectiveFrom: String(row.effectiveFrom),
    effectiveTo: row.effectiveTo ? String(row.effectiveTo) : null,
    mode: row.mode,
    fixedAmountPaise: Number(row.fixedAmountPaise ?? 0),
    percentBasisPoints: Number(row.percentBasisPoints ?? 0),
    gracePeriodDays: Number(row.gracePeriodDays ?? 0),
    description: String(row.description ?? ""),
  };
}

function chargeToSnapshot(row: any): PenaltyChargeSnapshot {
  return {
    id: String(row._id),
    societyId: String(row.societyId),
    billId: String(row.billId),
    userId: String(row.userId),
    configVersion: Number(row.configVersion),
    status: row.status,
    asOfDate: String(row.asOfDate),
    chargeDate: String(row.chargeDate),
    principalAtCalculationPaise: Number(row.principalAtCalculationPaise ?? 0),
    amountPaise: Number(row.amountPaise ?? 0),
    originalAmountPaise: Number(row.originalAmountPaise ?? row.amountPaise ?? 0),
    waivedAmountPaise: Number(row.waivedAmountPaise ?? 0),
    calculationReference: String(row.calculationReference ?? ""),
    reason: String(row.reason ?? ""),
    actorId: String(row.actorId ?? ""),
    requestId: String(row.requestId ?? ""),
    waivedAt: row.waivedAt instanceof Date ? row.waivedAt : null,
    waivedBy: row.waivedBy ? String(row.waivedBy) : null,
    waiverReason: String(row.waiverReason ?? ""),
    adjustedAt: row.adjustedAt instanceof Date ? row.adjustedAt : null,
    adjustedBy: row.adjustedBy ? String(row.adjustedBy) : null,
    adjustmentReason: String(row.adjustmentReason ?? ""),
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(0),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt : new Date(0),
  };
}

export function selectPenaltyConfig(configs: PenaltyConfigSnapshot[], asOfDate: string): PenaltyConfigSnapshot | null {
  const asOf = dayFromIso(asOfDate);
  const eligible = configs
    .filter((c) => dayFromIso(c.effectiveFrom) <= asOf)
    .filter((c) => c.effectiveTo === null || dayFromIso(c.effectiveTo) > asOf)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.version - b.version);
  return eligible[eligible.length - 1] ?? null;
}

export function computePenaltyAmountPaise(config: PenaltyConfigSnapshot, principalPaise: number): number {
  if (config.mode === "fixed") return Math.max(0, Math.trunc(config.fixedAmountPaise));
  return Math.max(0, Math.floor((principalPaise * config.percentBasisPoints) / 10000));
}

export function penaltyChargeDate(dueDate: string, gracePeriodDays: number): string {
  const d = new Date(`${dueDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, gracePeriodDays) + 1);
  return d.toISOString().slice(0, 10);
}

export async function listPenaltyConfigs(societyId: string) {
  const rows = await PenaltyConfig.find({ societyId }).sort({ version: 1 }).lean();
  return rows.map(toSnapshot);
}

export async function listPenaltyCharges(societyId: string, billId?: string) {
  const filter: Record<string, unknown> = { societyId };
  if (billId) filter.billId = billId;
  const rows = await PenaltyCharge.find(filter).sort({ createdAt: -1 }).lean();
  return rows.map(chargeToSnapshot);
}

export async function createPenaltyConfig(input: {
  societyId: string;
  actorId: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  mode: PenaltyMode;
  fixedAmountPaise?: number;
  percentBasisPoints?: number;
  gracePeriodDays: number;
  description?: string;
  reason: string;
  requestId?: string;
}) {
  if (!isValidDate(input.effectiveFrom)) throw new RangeError("Invalid effective date.");
  if (input.effectiveTo && !isValidDate(input.effectiveTo)) throw new RangeError("Invalid effective end date.");
  if (input.reason.trim().length < 3) throw new RangeError("A reason is required for configuration changes.");
  if (input.mode === "fixed" && (!Number.isSafeInteger(input.fixedAmountPaise ?? -1) || (input.fixedAmountPaise ?? 0) < 0)) {
    throw new RangeError("Invalid fixed penalty amount.");
  }
  if (input.mode === "percent" && (!Number.isSafeInteger(input.percentBasisPoints ?? -1) || (input.percentBasisPoints ?? 0) < 0 || (input.percentBasisPoints ?? 0) > 100000)) {
    throw new RangeError("Invalid penalty percent.");
  }
  if (!Number.isSafeInteger(input.gracePeriodDays) || input.gracePeriodDays < 0 || input.gracePeriodDays > 3650) {
    throw new RangeError("Invalid grace period.");
  }

  const configs = await PenaltyConfig.find({ societyId: input.societyId }).sort({ version: 1 }).lean();
  const latest = configs[configs.length - 1] as any | undefined;
  if (latest && dayFromIso(input.effectiveFrom) <= dayFromIso(String(latest.effectiveFrom))) {
    throw new RangeError("New penalty version must take effect after the latest configuration.");
  }
  if (latest && latest.effectiveTo === null && !input.effectiveTo) {
    await PenaltyConfig.updateOne({ _id: latest._id }, { $set: { effectiveTo: input.effectiveFrom } });
  }
  const version = configs.reduce((m: number, c: any) => Math.max(m, Number(c.version)), 0) + 1;
  const created = await PenaltyConfig.create({
    societyId: input.societyId,
    version,
    effectiveFrom: input.effectiveFrom,
    effectiveTo: input.effectiveTo ?? null,
    mode: input.mode,
    fixedAmountPaise: input.mode === "fixed" ? (input.fixedAmountPaise ?? 0) : 0,
    percentBasisPoints: input.mode === "percent" ? (input.percentBasisPoints ?? 0) : 0,
    gracePeriodDays: input.gracePeriodDays,
    description: input.description?.trim() ?? "",
    createdBy: input.actorId,
  });
  await writeAuditLog({
    societyId: input.societyId,
    actorId: input.actorId,
    action: "penalty.config_created",
    entityType: "PenaltyConfig",
    entityId: String(created._id),
    after: toSnapshot(created as any),
    reason: input.reason,
    requestId: input.requestId,
  });
  return toSnapshot(created as any);
}

export async function applyPenaltyForBill(input: {
  societyId: string;
  billId: string;
  actorId: string;
  asOfDate: string;
  reason?: string;
  requestId?: string;
}) {
  if (!isValidDate(input.asOfDate)) throw new RangeError("Invalid as-of date.");
  const bill = await Bill.findOne({ _id: input.billId, societyId: input.societyId }).lean();
  if (!bill) throw new RangeError("Bill not found.");
  if (["paid", "cancelled", "draft"].includes(String((bill as any).status))) {
    return { ok: false as const, message: "Bill is not eligible for penalty." };
  }
  const billingPeriod = String((bill as any).billingPeriod);
  const locked = await isPeriodLocked(input.societyId, billingPeriod);
  if (locked) throw new RangeError("Cannot apply penalty to a locked financial period.");

  const existing = await PenaltyCharge.findOne({ societyId: input.societyId, billId: input.billId, status: "active" }).lean();
  if (existing) {
    return { ok: true as const, replayed: true, penaltyPaise: Number((existing as any).amountPaise ?? 0), chargeId: String((existing as any)._id) };
  }

  const dueDate = new Date((bill as any).dueDate).toISOString().slice(0, 10);
  const configs = await listPenaltyConfigs(input.societyId);
  const config = selectPenaltyConfig(configs, input.asOfDate);
  if (!config) return { ok: false as const, message: "No penalty configuration." };

  const chargeOn = penaltyChargeDate(dueDate, config.gracePeriodDays);
  if (dayFromIso(input.asOfDate) < dayFromIso(chargeOn)) {
    return { ok: false as const, message: "Penalty grace period has not elapsed." };
  }
  const outstandingPrincipal = Number((bill as any).outstandingPrincipalPaise ?? 0);
  if (outstandingPrincipal <= 0) {
    return { ok: false as const, message: "No outstanding principal; penalty not applicable." };
  }

  const amountPaise = computePenaltyAmountPaise(config, outstandingPrincipal);
  const reference = sha256(["penalty-v1", input.societyId, input.billId, String(config.version), chargeOn, String(amountPaise)].join("|"));


  const session = await mongoose.startSession();
  try {
    let result: any = null;
    await session.withTransaction(async () => {
      const dup = await PenaltyCharge.findOne({ societyId: input.societyId, calculationReference: reference }).session(session).lean();
      if (dup) {
        result = { ok: true as const, replayed: true, penaltyPaise: Number((dup as any).amountPaise ?? 0), chargeId: String((dup as any)._id) };
        return;
      }
      const active = await PenaltyCharge.findOne({ societyId: input.societyId, billId: input.billId, status: "active" }).session(session).lean();
      if (active) {
        result = { ok: true as const, replayed: true, penaltyPaise: Number((active as any).amountPaise ?? 0), chargeId: String((active as any)._id) };
        return;
      }
      const fresh: any = await Bill.findOne({ _id: input.billId, societyId: input.societyId }).session(session);
      if (!fresh) throw new RangeError("Bill not found.");
      if (Number(fresh.penaltyPaise ?? 0) > 0) {
        result = { ok: true as const, replayed: true, penaltyPaise: Number(fresh.penaltyPaise ?? 0), chargeId: null };
        return;
      }
      const created = await PenaltyCharge.create([{ 
        societyId: input.societyId,
        billId: input.billId,
        userId: fresh.userId,
        configVersion: config.version,
        status: "active",
        asOfDate: input.asOfDate,
        chargeDate: chargeOn,
        principalAtCalculationPaise: Number(fresh.outstandingPrincipalPaise ?? 0),
        amountPaise,
        originalAmountPaise: amountPaise,
        waivedAmountPaise: 0,
        calculationReference: reference,
        reason: input.reason ?? "Automatic/configured penalty application.",
        actorId: input.actorId,
        requestId: input.requestId ?? "",
      }], { session });

      const updated = await Bill.findOneAndUpdate(
        { _id: input.billId, societyId: input.societyId, penaltyPaise: 0 },
        billPipelineUpdate({ penaltyPaise: amountPaise }) as never,
        { new: true, session, updatePipeline: true }
      );
      if (!updated) throw new Error("Penalty already applied or bill changed.");
      await syncBillMirror(input.societyId, input.billId, session);
      await writeAuditLog({
        societyId: input.societyId,
        actorId: input.actorId,
        action: "penalty.applied",
        entityType: "PenaltyCharge",
        entityId: String(created[0]._id),
        after: { billId: input.billId, amountPaise, configVersion: config.version, chargeDate: chargeOn },
        reason: input.reason ?? "Penalty applied.",
        requestId: input.requestId,
      }, session);
      result = { ok: true as const, replayed: false, penaltyPaise: amountPaise, chargeId: String(created[0]._id) };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function waivePenaltyForBill(input: {
  societyId: string;
  billId: string;
  actorId: string;
  actorRole: "owner" | "admin";
  amountPaise: number;
  reason: string;
  requestId?: string;
}) {
  if (!["owner", "admin"].includes(input.actorRole)) {
    throw new RangeError("Society admin access required.");
  }
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new RangeError("Invalid waiver amount.");
  }
  if (input.reason.trim().length < 3) {
    throw new RangeError("A reason is required for penalty waiver.");
  }

  const bill = await Bill.findOne({ _id: input.billId, societyId: input.societyId }).lean();
  if (!bill) throw new RangeError("Bill not found.");

  const billingPeriod = String((bill as any).billingPeriod);
  const locked = await isPeriodLocked(input.societyId, billingPeriod);
  if (locked) throw new RangeError("Cannot waive penalty for a locked financial period.");

  const charge = await PenaltyCharge.findOne({ societyId: input.societyId, billId: input.billId, status: "active" }).lean();
  if (!charge) {
    return { ok: false as const, message: "No active penalty charge found for this bill." };
  }

  const currentPenaltyPaise = Number((bill as any).penaltyPaise ?? 0);
  const currentPaidPenaltyPaise = Number((bill as any).paidPenaltyPaise ?? 0);
  const currentWaivedPenaltyPaise = Number((bill as any).waivedPenaltyPaise ?? 0);
  const penaltyDuePaise = Math.max(0, currentPenaltyPaise - currentPaidPenaltyPaise - currentWaivedPenaltyPaise);

  if (input.amountPaise > penaltyDuePaise) {
    throw new RangeError("Waiver amount exceeds the unpaid penalty on this bill.");
  }

  const session = await mongoose.startSession();
  try {
    let result: any = null;
    await session.withTransaction(async () => {
      const freshCharge = await PenaltyCharge.findOne({ societyId: input.societyId, billId: input.billId, status: "active" }).session(session);
      if (!freshCharge) {
        throw new RangeError("Penalty charge not found or already modified.");
      }

      const freshBill = await Bill.findOne({ _id: input.billId, societyId: input.societyId }).session(session);
      if (!freshBill) throw new RangeError("Bill not found.");

      const freshPenaltyPaise = Number((freshBill as any).penaltyPaise ?? 0);
      const freshPaidPenaltyPaise = Number((freshBill as any).paidPenaltyPaise ?? 0);
      const freshWaivedPenaltyPaise = Number((freshBill as any).waivedPenaltyPaise ?? 0);
      const freshPenaltyDuePaise = Math.max(0, freshPenaltyPaise - freshPaidPenaltyPaise - freshWaivedPenaltyPaise);

      if (input.amountPaise > freshPenaltyDuePaise) {
        throw new RangeError("Waiver amount exceeds the unpaid penalty on this bill.");
      }

      const newWaivedAmountPaise = Number(freshCharge.waivedAmountPaise ?? 0) + input.amountPaise;
      if (newWaivedAmountPaise > Number(freshCharge.originalAmountPaise ?? freshCharge.amountPaise)) {
        throw new RangeError("Waiver amount exceeds original penalty amount.");
      }

      freshCharge.status = "waived";
      freshCharge.waivedAmountPaise = newWaivedAmountPaise;
      freshCharge.waivedAt = new Date();
      freshCharge.waivedBy = input.actorId;
      freshCharge.waiverReason = input.reason.trim();
      await freshCharge.save({ session });

      const updatedBill = await Bill.findOneAndUpdate(
        { _id: input.billId, societyId: input.societyId, waivedPenaltyPaise: freshWaivedPenaltyPaise },
        billPipelineUpdate({ waivedPenaltyPaise: input.amountPaise }) as never,
        { new: true, session, updatePipeline: true }
      );
      if (!updatedBill) throw new Error("Bill penalty waiver failed - concurrent modification.");

      await syncBillMirror(input.societyId, input.billId, session);

      await writeAuditLog({
        societyId: input.societyId,
        actorId: input.actorId,
        action: "penalty.waived",
        entityType: "PenaltyCharge",
        entityId: String(freshCharge._id),
        before: {
          penaltyPaise: freshPenaltyPaise,
          waivedPenaltyPaise: freshWaivedPenaltyPaise,
          penaltyDuePaise: freshPenaltyDuePaise,
        },
        after: {
          penaltyPaise: freshPenaltyPaise,
          waivedPenaltyPaise: Number(updatedBill.waivedPenaltyPaise ?? 0),
          waivedAmount: input.amountPaise,
        },
        reason: input.reason.trim(),
        requestId: input.requestId,
      }, session);

      result = { ok: true as const, waivedAmountPaise: input.amountPaise, chargeId: String(freshCharge._id) };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function adjustPenaltyForBill(input: {
  societyId: string;
  billId: string;
  actorId: string;
  actorRole: "owner" | "admin";
  newAmountPaise: number;
  reason: string;
  requestId?: string;
}) {
  if (!["owner", "admin"].includes(input.actorRole)) {
    throw new RangeError("Society admin access required.");
  }
  if (!Number.isSafeInteger(input.newAmountPaise) || input.newAmountPaise < 0) {
    throw new RangeError("Invalid penalty amount.");
  }
  if (input.reason.trim().length < 3) {
    throw new RangeError("A reason is required for penalty adjustment.");
  }

  const bill = await Bill.findOne({ _id: input.billId, societyId: input.societyId }).lean();
  if (!bill) throw new RangeError("Bill not found.");

  const billingPeriod = String((bill as any).billingPeriod);
  const locked = await isPeriodLocked(input.societyId, billingPeriod);
  if (locked) throw new RangeError("Cannot adjust penalty for a locked financial period.");

  const charge = await PenaltyCharge.findOne({ societyId: input.societyId, billId: input.billId, status: { $in: ["active", "waived", "adjusted"] } }).lean();
  if (!charge) {
    return { ok: false as const, message: "No penalty charge found for this bill." };
  }

  const currentPenaltyPaise = Number((bill as any).penaltyPaise ?? 0);
  const currentPaidPenaltyPaise = Number((bill as any).paidPenaltyPaise ?? 0);
  const currentWaivedPenaltyPaise = Number((bill as any).waivedPenaltyPaise ?? 0);

  if (input.newAmountPaise < currentPaidPenaltyPaise) {
    throw new RangeError("Adjusted penalty amount cannot be less than paid penalty amount.");
  }

  const session = await mongoose.startSession();
  try {
    let result: any = null;
    await session.withTransaction(async () => {
      const freshCharge = await PenaltyCharge.findOne({ societyId: input.societyId, billId: input.billId, status: { $in: ["active", "waived", "adjusted"] } }).session(session);
      if (!freshCharge) {
        throw new RangeError("Penalty charge not found or already modified.");
      }

      const freshBill = await Bill.findOne({ _id: input.billId, societyId: input.societyId }).session(session);
      if (!freshBill) throw new RangeError("Bill not found.");

      const freshPenaltyPaise = Number((freshBill as any).penaltyPaise ?? 0);
      const freshPaidPenaltyPaise = Number((freshBill as any).paidPenaltyPaise ?? 0);
      const freshWaivedPenaltyPaise = Number((freshBill as any).waivedPenaltyPaise ?? 0);

      if (input.newAmountPaise < freshPaidPenaltyPaise) {
        throw new RangeError("Adjusted penalty amount cannot be less than paid penalty amount.");
      }

      const delta = input.newAmountPaise - freshPenaltyPaise;
      const newWaivedAmount = Math.max(0, Number(freshCharge.originalAmountPaise ?? freshCharge.amountPaise) - input.newAmountPaise);

      freshCharge.status = "adjusted";
      freshCharge.amountPaise = input.newAmountPaise;
      freshCharge.waivedAmountPaise = newWaivedAmount;
      freshCharge.adjustedAt = new Date();
      freshCharge.adjustedBy = input.actorId;
      freshCharge.adjustmentReason = input.reason.trim();
      await freshCharge.save({ session });

      const updatedBill = await Bill.findOneAndUpdate(
        { _id: input.billId, societyId: input.societyId, penaltyPaise: freshPenaltyPaise },
        billPipelineUpdate({ penaltyPaise: delta }) as never,
        { new: true, session, updatePipeline: true }
      );
      if (!updatedBill) throw new Error("Bill penalty adjustment failed - concurrent modification.");

      await syncBillMirror(input.societyId, input.billId, session);

      await writeAuditLog({
        societyId: input.societyId,
        actorId: input.actorId,
        action: "penalty.adjusted",
        entityType: "PenaltyCharge",
        entityId: String(freshCharge._id),
        before: {
          penaltyPaise: freshPenaltyPaise,
          paidPenaltyPaise: freshPaidPenaltyPaise,
          waivedPenaltyPaise: freshWaivedPenaltyPaise,
        },
        after: {
          penaltyPaise: input.newAmountPaise,
          paidPenaltyPaise: freshPaidPenaltyPaise,
          waivedPenaltyPaise: Number(updatedBill.waivedPenaltyPaise ?? 0),
          delta,
        },
        reason: input.reason.trim(),
        requestId: input.requestId,
      }, session);

      result = { ok: true as const, newAmountPaise: input.newAmountPaise, chargeId: String(freshCharge._id) };
    });
    return result;
  } finally {
    await session.endSession();
  }
}
