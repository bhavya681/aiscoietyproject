import type { NextRequest } from "next/server";
import { apiError } from "@/app/lib/apiResponse";

export function requireCronSecret(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return { ok: false as const, response: apiError("CRON_SECRET is not configured.", 503) };
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || token !== secret) return { ok: false as const, response: apiError("Unauthorized.", 401) };
  return { ok: true as const };
}
