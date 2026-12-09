import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { apiError } from "@/app/lib/apiResponse";

function equalsSecret(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(actualBytes, expectedBytes);
}

export function requireCronSecret(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return { ok: false as const, response: apiError("CRON_SECRET is not configured.", 503) };
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || !equalsSecret(token, secret)) return { ok: false as const, response: apiError("Unauthorized.", 401) };
  return { ok: true as const };
}
