import mongoose, { type ClientSession } from "mongoose";

import { connectDB } from "@/app/lib/mongodb";

export class TransactionUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransactionUnavailableError";
  }
}

function isTransactionUnsupported(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes("Transaction numbers are only allowed") ||
    msg.includes("replica set") ||
    msg.includes("mongos")
  );
}

export async function runInTransaction<T>(
  operation: (session: ClientSession | null) => Promise<T>
): Promise<T> {
  await connectDB();

  const session = await mongoose.startSession();

  try {
    let result!: T;

    try {
      await session.withTransaction(async () => {
        result = await operation(session);
      });
      return result;
    } catch (error) {
      if (!isTransactionUnsupported(error)) {
        throw error;
      }
      // Fallback for standalone MongoDB (no replica set) in local/dev.
      return await operation(null);
    }
  } finally {
    await session.endSession();
  }
}
