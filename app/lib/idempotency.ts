import { createHash, randomUUID } from "node:crypto";

import { connectDB } from "@/app/lib/mongodb";
import IdempotencyKey from "@/app/models/IdempotencyKey";

const DEFAULT_TTL_MS = 30 * 60 * 1000;
const PENDING_RETRY_MS = 2_000;
const PENDING_MAX_ATTEMPTS = 15;

type IdempotencyKeyDocument = NonNullable<
  Awaited<ReturnType<typeof IdempotencyKey.findOne>>
>;

export class IdempotencyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdempotencyConflictError";
  }
}

export type IdempotencyInput<T, TResult> = {
  scope: string;
  key?: string;
  userId: string;
  societyId?: string;
  requestPayload: T;
  ttlMs?: number;
  treatResultAsFailure?: (result: TResult) => boolean;
};

export type IdempotencyResult<T> = {
  result: T;
  replayed: boolean;
  key: string;
};

function hashPayload(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(payload ?? null))
    .digest("hex");
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: number }).code === 11000
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withIdempotency<TResult, TPayload>(
  input: IdempotencyInput<TPayload, TResult>,
  handler: () => Promise<TResult>
): Promise<IdempotencyResult<TResult>> {
  await connectDB();

  const key = input.key?.trim() || randomUUID();
  const scope = input.scope;
  const identity = {
    userId: input.userId,
    societyId: input.societyId ?? null,
  };
  const requestHash = hashPayload({ identity, payload: input.requestPayload });
  const now = Date.now();
  const expiresAt = new Date(now + (input.ttlMs ?? DEFAULT_TTL_MS));

  const filter = {
    scope,
    key,
    userId: input.userId,
    societyId: input.societyId ?? null,
  };

  const resolve = (
    existing: IdempotencyKeyDocument
  ): IdempotencyResult<TResult> | null => {
    if (existing.expiresAt.getTime() <= now) {
      return null;
    }

    // The hash includes the caller, so a hash mismatch also covers a key that
    // belongs to another user or society. Never replay their response.
    if (existing.requestHash !== requestHash) {
      throw new IdempotencyConflictError(
        "This idempotency key was already used for a different request."
      );
    }

    if (existing.status === "completed") {
      return {
        result: existing.response as TResult,
        replayed: true,
        key,
      };
    }

    if (existing.status === "in_progress") {
      throw new IdempotencyConflictError(
        "A request with this idempotency key is already in progress."
      );
    }

    // A failed request may safely be retried with the same key.
    return null;
  };

  const remove = async (id: unknown) => {
    await IdempotencyKey.deleteOne({ _id: id });
  };

  const claim = () =>
    IdempotencyKey.findOneAndUpdate(
      filter,
      {
        $setOnInsert: {
          scope,
          key,
          requestHash,
          userId: input.userId,
          societyId: input.societyId ?? null,
          status: "in_progress",
          response: null,
          expiresAt,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

  for (let attempt = 0; attempt < PENDING_MAX_ATTEMPTS; attempt += 1) {
    const existing = await IdempotencyKey.findOne(filter);

    if (existing) {
      const replay = resolve(existing);

      if (replay) {
        return replay;
      }

      if (existing.status === "in_progress" && existing.expiresAt.getTime() > now) {
        await delay(PENDING_RETRY_MS);
        continue;
      }

      await remove(existing._id);
    }

    let claimed: IdempotencyKeyDocument | null = null;

    try {
      claimed = await claim();
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }

      await delay(PENDING_RETRY_MS);
      continue;
    }

    if (!claimed) {
      throw new Error("Could not claim the idempotency key.");
    }

    const recordFilter = { _id: claimed._id };

    try {
      const result = await handler();

      if (input.treatResultAsFailure?.(result)) {
        await IdempotencyKey.updateOne(recordFilter, {
          $set: { status: "failed", response: null },
        });
      } else {
        await IdempotencyKey.updateOne(recordFilter, {
          $set: { status: "completed", response: result },
        });
      }

      return { result, replayed: false, key };
    } catch (error) {
      await IdempotencyKey.updateOne(recordFilter, {
        $set: { status: "failed", response: null },
      });

      throw error;
    }
  }

  throw new IdempotencyConflictError(
    "A request with this idempotency key is already in progress."
  );
}
