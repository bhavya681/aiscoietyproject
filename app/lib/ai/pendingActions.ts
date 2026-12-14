import { randomUUID } from "node:crypto";

import { connectDB } from "@/app/lib/mongodb";
import PendingAction from "@/app/models/PendingAction";
import type { PaymentMethod } from "@/app/lib/maintenanceService";

const ACTION_TTL_MS = 5 * 60 * 1000;

export type PendingActionType = "pay_maintenance" | "delete_maintenance";

export type PendingAction = {
  id: string;
  type: PendingActionType;
  userId: string;
  societyId?: string;
  societyRole?: "owner" | "admin" | "chairman" | "secretary" | "treasurer" | "accountant" | "internal_auditor" | "external_auditor" | "watchman" | "resident";
  maintenanceId: string;
  amount: number;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  createdAt: number;
  expiresAt: number;
};

type PendingActionRow = {
  id: string;
  type: PendingActionType;
  userId: unknown;
  societyId?: unknown;
  societyRole?: "owner" | "admin" | "chairman" | "secretary" | "treasurer" | "accountant" | "internal_auditor" | "external_auditor" | "watchman" | "resident";
  maintenanceId: unknown;
  amount: number;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  createdAt: Date;
  expiresAt: Date;
};

function serialize(row: PendingActionRow): PendingAction {
  return {
    id: row.id,
    type: row.type,
    userId: String(row.userId),
    societyId: row.societyId ? String(row.societyId) : undefined,
    societyRole: row.societyRole,
    maintenanceId: String(row.maintenanceId),
    amount: row.amount,
    amountPaise: row.amountPaise,
    paymentMethod: row.paymentMethod,
    createdAt: row.createdAt.getTime(),
    expiresAt: row.expiresAt.getTime(),
  };
}

export async function createPendingPayment(input: {
  userId: string;
  societyId?: string;
  societyRole?: "owner" | "admin" | "chairman" | "secretary" | "treasurer" | "accountant" | "internal_auditor" | "external_auditor" | "watchman" | "resident";
  maintenanceId: string;
  amount: number;
  amountPaise: number;
  paymentMethod: PaymentMethod;
}): Promise<PendingAction> {
  await connectDB();

  const now = new Date();

  await PendingAction.updateMany(
    { userId: input.userId, status: "pending" },
    { $set: { status: "superseded" } }
  );

  const action = await PendingAction.create({
    id: randomUUID(),
    type: "pay_maintenance",
    userId: input.userId,
    societyId: input.societyId ?? null,
    societyRole: input.societyRole ?? "resident",
    maintenanceId: input.maintenanceId,
    amount: input.amount,
    amountPaise: input.amountPaise,
    paymentMethod: input.paymentMethod,
    status: "pending",
    expiresAt: new Date(now.getTime() + ACTION_TTL_MS),
  });

  return serialize(action as unknown as PendingActionRow);
}

export async function createPendingDelete(input: {
  userId: string;
  societyId?: string;
  societyRole?: "owner" | "admin" | "chairman" | "secretary" | "treasurer" | "accountant" | "internal_auditor" | "external_auditor" | "watchman" | "resident";
  maintenanceId: string;
}): Promise<PendingAction> {
  // Destructive actions are restricted to society admins and owners.
  if (input.societyRole !== "owner" && input.societyRole !== "admin") {
    throw new Error("Only society admins or owners can delete maintenance records.");
  }

  await connectDB();

  const now = new Date();

  await PendingAction.updateMany(
    { userId: input.userId, type: "delete_maintenance", status: "pending" },
    { $set: { status: "superseded" } }
  );

  const action = await PendingAction.create({
    id: randomUUID(),
    type: "delete_maintenance",
    userId: input.userId,
    societyId: input.societyId ?? null,
    societyRole: input.societyRole,
    maintenanceId: input.maintenanceId,
    amount: 0,
    amountPaise: 0,
    paymentMethod: "manual",
    status: "pending",
    expiresAt: new Date(now.getTime() + ACTION_TTL_MS),
  });

  return serialize(action as unknown as PendingActionRow);
}

export async function getPendingAction(
  id: string,
  userId: string,
  type: PendingActionType,
  societyId?: string
): Promise<PendingAction | null> {
  await connectDB();

  const filter: Record<string, unknown> = {
    id,
    userId,
    type,
    status: "pending",
    expiresAt: { $gt: new Date() },
  };

  if (societyId) {
    filter.societyId = societyId;
  }

  const action = (await PendingAction.findOne(filter).lean()) as
    | PendingActionRow
    | null;

  return action ? serialize(action) : null;
}

export async function consumePendingAction(id: string): Promise<boolean> {
  await connectDB();

  const result = await PendingAction.findOneAndUpdate(
    { id, status: "pending" },
    { $set: { status: "consumed", consumedAt: new Date() } }
  );

  return Boolean(result);
}

export async function findPendingActionForUser(
  userId: string,
  societyId?: string
): Promise<PendingAction | null> {
  await connectDB();

  const filter: Record<string, unknown> = {
    userId,
    status: "pending",
    expiresAt: { $gt: new Date() },
  };

  if (societyId) {
    filter.societyId = societyId;
  }

  const action = (await PendingAction.findOne(filter)
    .sort({ createdAt: -1 })
    .lean()) as PendingActionRow | null;

  return action ? serialize(action) : null;
}
