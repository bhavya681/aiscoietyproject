import mongoose, { type ClientSession } from "mongoose";

import { connectDB } from "@/app/lib/mongodb";

export class TransactionUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransactionUnavailableError";
  }
}

export async function runInTransaction<T>(
  operation: (session: ClientSession) => Promise<T>
): Promise<T> {
  await connectDB();

  const session = await mongoose.startSession();

  try {
    let result!: T;

    await session.withTransaction(async () => {
      result = await operation(session);
    });

    return result;
  } finally {
    await session.endSession();
  }
}
