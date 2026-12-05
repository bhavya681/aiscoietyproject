import { createHash } from "node:crypto";
import mongoose from "mongoose";
import CronRun from "@/app/models/CronRun";
import Society from "@/app/models/Society";
import Bill from "@/app/models/Bill";
import { lockExpiredFinancialPeriods } from "@/app/lib/financialPeriodLocking";
import dbConnect from "@/app/lib/mongodb";
import { applyPenaltyForBill } from "@/app/lib/penaltyEngine";
import { billDuePaise } from "@/app/lib/billingService";
import { notifyUserBestEffort } from "@/app/lib/notifications";
import { writeAuditLog } from "@/app/lib/audit";

const SYSTEM_ACTOR_ID = "000000000000000000000000";

function monthKey(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
}

export async function runCronJob(name: string, handler: () => Promise<Record<string, unknown>>) {
  await dbConnect();
  const key = `${name}:${monthKey()}`;
  try {
    const run = await CronRun.create({ jobName: name, idempotencyKey: key, status: "running", startedAt: new Date() });
    try {
      const result = await handler();
      await CronRun.updateOne({ _id: run._id }, { $set: { status: "success", finishedAt: new Date(), result: result as any } });
      return { ok: true as const, replayed: false, key, result };
    } catch (err: any) {
      await CronRun.updateOne({ _id: run._id }, { $set: { status: "failed", finishedAt: new Date(), error: err?.message ?? "Unknown error" } });
      throw err;
    }
  } catch (err: any) {
    // duplicate key => already ran
    if (err?.code === 11000) {
      const existing = await CronRun.findOne({ idempotencyKey: key }).lean();
      return { ok: true as const, replayed: true, key, result: (existing as any)?.result ?? null, status: (existing as any)?.status ?? "unknown" };
    }
    throw err;
  }
}

export async function jobFinancialLock() {
  return runCronJob("financial-lock", async () => {
    const r = await lockExpiredFinancialPeriods({ actorId: SYSTEM_ACTOR_ID, now: new Date() });
    return r as any;
  });
}

export async function jobOverdue() {
  return runCronJob("overdue-bills", async () => {
    const now = new Date();
    const res = await Bill.updateMany(
      { status: { $in: ["issued", "partially_paid"] }, dueDate: { $lt: now } },
      { $set: { status: "overdue", paymentStatus: "unpaid" } }
    );
    // don't overwrite partially_paid paymentStatus incorrectly; fix
    await Bill.updateMany(
      { status: "overdue", paidPaise: { $gt: 0 }, $expr: { $lt: ["$paidPaise", "$amountPaise"] } },
      { $set: { paymentStatus: "partially_paid" } }
    );
    return { matched: (res as any).matchedCount ?? 0, modified: (res as any).modifiedCount ?? 0 };
  });
}

export async function jobPenalty() {
  return runCronJob("penalty-apply", async () => {
    const nowIso = new Date().toISOString().slice(0,10);
    const bills = await Bill.find({ status: { $in: ["issued", "partially_paid", "overdue"] } }).select("_id societyId").limit(500).lean();
    let applied = 0, skipped = 0, failed = 0;
    for (const b of bills as any[]) {
      try {
        const r = await applyPenaltyForBill({ societyId: String(b.societyId), billId: String(b._id), actorId: SYSTEM_ACTOR_ID, asOfDate: nowIso, reason: "Scheduled penalty application" });
        if ((r as any).ok && !(r as any).replayed) applied++; else skipped++;
      } catch { failed++; }
    }
    return { scanned: bills.length, applied, skipped, failed };
  });
}

export async function jobReminders() {
  return runCronJob("reminders", async () => {
    const now = new Date();
    const in7 = new Date(now.getTime() + 7*24*3600*1000);
    // due soon
    const dueSoon = await Bill.find({ status: { $in: ["issued","partially_paid"] }, dueDate: { $gte: now, $lte: in7 } }).select("_id userId societyId amountPaise paidPaise dueDate").limit(200).lean();
    let sent = 0;
    for (const b of dueSoon as any[]) {
      const due = billDuePaise(b as any);
      if (due <= 0) continue;
      await notifyUserBestEffort({ userId: String(b.userId), societyId: String(b.societyId), type: "reminder_due_soon", title: "Bill due soon", message: `You have an upcoming bill due on ${new Date(b.dueDate).toISOString().slice(0,10)}.`, metadata: { billId: String(b._id), duePaise: due } });
      sent++;
    }
    const overdue = await Bill.find({ status: { $in: ["issued","partially_paid","overdue"] }, dueDate: { $lt: now } }).select("_id userId societyId amountPaise paidPaise dueDate").limit(200).lean();
    for (const b of overdue as any[]) {
      const due = billDuePaise(b as any);
      if (due <= 0) continue;
      await notifyUserBestEffort({ userId: String(b.userId), societyId: String(b.societyId), type: "reminder_overdue", title: "Overdue bill reminder", message: `Your bill due on ${new Date(b.dueDate).toISOString().slice(0,10)} is overdue.`, metadata: { billId: String(b._id), duePaise: due } });
      sent++;
    }
    return { sent, dueSoon: dueSoon.length, overdue: overdue.length };
  });
}

export async function jobInterest() {
  // Interest calculation is config-driven and can be expensive/ambiguous to auto-run safely without a defined policy.
  // We record a run and leave calculation to admin-triggered /billing/interest/calculate for now.
  return runCronJob("interest-calc", async () => {
    return { skipped: true, reason: "Interest auto-calculation requires explicit admin policy; use manual calculate endpoint." };
  });
}
