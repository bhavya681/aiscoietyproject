import { connectDB } from "./mongodb.ts";
import RateLimitBucket from "../models/RateLimitBucket.ts";

/**
 * Prefer the platform's real client address, while keeping a stable fallback
 * for local development and non-proxied requests. This value is only used as
 * a throttling key; it is never used for authorization.
 */
export function getClientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "unknown";
}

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
