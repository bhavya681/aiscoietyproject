import mongoose from "mongoose";

import { connectDB } from "../app/lib/mongodb.ts";

import User from "../app/models/User.ts";
import Society from "../app/models/Society.ts";
import Membership from "../app/models/Membership.ts";
import Maintenance from "../app/models/Maintenance.ts";
import Bill from "../app/models/Bill.ts";
import Payment from "../app/models/Payment.ts";
import PaymentAllocation from "../app/models/PaymentAllocation.ts";
import InterestConfig from "../app/models/InterestConfig.ts";
import InterestCalculation from "../app/models/InterestCalculation.ts";
import InterestWaiver from "../app/models/InterestWaiver.ts";
import AuditLog from "../app/models/AuditLog.ts";
import Invoice from "../app/models/Invoice.ts";
import IdempotencyKey from "../app/models/IdempotencyKey.ts";
import RateLimitBucket from "../app/models/RateLimitBucket.ts";
import PendingAction from "../app/models/PendingAction.ts";
import Message from "../app/models/Message.ts";

const models = {
  User,
  Society,
  Membership,
  Maintenance,
  Bill,
  Payment,
  PaymentAllocation,
  InterestConfig,
  InterestCalculation,
  InterestWaiver,
  AuditLog,
  Invoice,
  IdempotencyKey,
  RateLimitBucket,
  PendingAction,
  Message,
};

function keySignature(index: { key: Record<string, unknown> }): string {
  return JSON.stringify(index.key);
}

async function main() {
  await connectDB();

  let total = 0;
  const duplicateReport: string[] = [];

  for (const [name, model] of Object.entries(models)) {
    await model.createIndexes();
    const indexes = await model.collection.indexes();
    total += indexes.length;

    const seen = new Map<string, number>();
    for (const idx of indexes) {
      const sig = keySignature(idx);
      seen.set(sig, (seen.get(sig) ?? 0) + 1);
    }
    for (const [sig, count] of seen) {
      if (count > 1) {
        duplicateReport.push(`${name}: duplicate key ${sig} x${count}`);
      }
    }

    console.log(`\n${name} (${indexes.length} indexes)`);
    for (const idx of indexes) {
      const opts = idx.unique ? " unique" : "";
      const ttl = idx.expireAfterSeconds !== undefined ? ` ttl=${idx.expireAfterSeconds}` : "";
      console.log(`  - ${idx.name}: ${JSON.stringify(idx.key)}${opts}${ttl}`);
    }
  }

  console.log(`\nTOTAL INDEXES: ${total}`);

  if (duplicateReport.length) {
    console.log("\nDUPLICATES FOUND:");
    for (const line of duplicateReport) console.log(`  ${line}`);
    process.exitCode = 2;
  } else {
    console.log("\nNo duplicate indexes detected. Index creation verified.");
  }

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error("Index verification failed:", error);
  process.exitCode = 1;
});