import { connectDB } from "./mongodb.ts";
import RateLimitBucket from "../models/RateLimitBucket.ts";

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; limit: number; remaining: number; resetAt: number }> {
  await connectDB();

  const now = Date.now();
  const windowStart = now - (now % windowMs);
  const resetAt = windowStart + windowMs;
  const bucketKey = `${key}:${resetAt}`;

  const doc = (await RateLimitBucket.findOneAndUpdate(
    { key: bucketKey, resetAt: new Date(resetAt) },
    { $inc: { count: 1 }, $setOnInsert: { key: bucketKey, resetAt: new Date(resetAt) } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean()) as { count?: number } | null;

  const count = Number(doc?.count ?? 1);

  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt,
  };
}
