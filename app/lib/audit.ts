import type { ClientSession } from "mongoose";

import { connectDB } from "./mongodb.ts";
import AuditLog from "../models/AuditLog.ts";

const SENSITIVE_KEY = /(password|token|secret|apikey|authorization|cookie|credential)/i;

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    return value.length > 2000 ? `${value.slice(0, 2000)}...` : value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  }

  if (typeof value === "object") {
    const result: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key)) {
        result[key] = "[redacted]";
        continue;
      }

      result[key] = sanitize(item, depth + 1);
    }

    return result;
  }

  return String(value);
}

export type AuditInput = {
  societyId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  requestId?: string;
};

export async function writeAuditLog(
  input: AuditInput,
  session?: ClientSession | null
): Promise<void> {
  await connectDB();

  const document = {
    societyId: input.societyId,
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: sanitize(input.before ?? null),
    after: sanitize(input.after ?? null),
    reason: input.reason ?? "",
    requestId: input.requestId ?? "",
  };

  if (session) {
    await AuditLog.create([document], { session });
    return;
  }

  await AuditLog.create(document);
}
