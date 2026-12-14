import type { NextRequest } from "next/server";

import { apiError } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import {
  getSocietyContext,
  hasSocietyPermission,
  type SocietyContext,
} from "@/app/lib/society";
import WatchmanAssignment from "@/app/models/WatchmanAssignment";

export function coordinate(value: unknown, min: number, max: number): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

export function safeRecordedAt(value: unknown): Date {
  if (typeof value !== "string" && typeof value !== "number") return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export function distanceMetres(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number
): number {
  const radius = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(latitudeB - latitudeA);
  const dLon = toRadians(longitudeB - longitudeA);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type WatchmanContext = SocietyContext & {
  assignment: NonNullable<Awaited<ReturnType<typeof WatchmanAssignment.findOne>>>
};

export async function getWatchmanContext(
  request: NextRequest
): Promise<
  | { ok: true; context: WatchmanContext }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const result = await getSocietyContext(request);
  if (!result.ok) return { ok: false, response: apiError(result.message, result.status) };

  if (result.context.membershipRole !== "watchman") {
    return { ok: false, response: apiError("Watchman access required.", 403) };
  }

  const assignment = await WatchmanAssignment.findOne({
    societyId: result.context.societyId,
    userId: result.context.auth.userId,
    active: true,
  });

  if (!assignment) {
    return { ok: false, response: apiError("Your Watchman assignment is inactive.", 403) };
  }

  return { ok: true, context: { ...result.context, assignment } };
}

export async function getSecurityAdminContext(
  request: NextRequest
): Promise<
  | { ok: true; context: SocietyContext }
  | { ok: false; response: ReturnType<typeof apiError> }
> {
  const result = await getSocietyContext(request);
  if (!result.ok) return { ok: false, response: apiError(result.message, result.status) };

  const role = result.context.membershipRole;
  if (role === "watchman" || !hasSocietyPermission(role, "manage_security")) {
    return { ok: false, response: apiError("Security administrator access required.", 403) };
  }

  return result;
}

export function validId(value: unknown): value is string {
  return typeof value === "string" && isValidObjectId(value);
}
