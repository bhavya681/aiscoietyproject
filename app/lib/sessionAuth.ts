import type { NextRequest } from "next/server";

import {
  getAuthenticatedUser,
  isValidObjectId,
  type AuthUser,
} from "@/app/lib/auth";
import { connectDB } from "@/app/lib/mongodb";
import User from "@/app/models/User";

/** Checks token validity and the current account session version. */
export async function getCurrentAuthenticatedUser(
  request: NextRequest
): Promise<AuthUser | null> {
  const auth = getAuthenticatedUser(request);
  if (!auth || !isValidObjectId(auth.userId)) return null;

  await connectDB();
  const account = await User.findById(auth.userId).select("sessionVersion").lean();
  if (!account) return null;

  return Number(account.sessionVersion ?? 0) === Number(auth.sessionVersion ?? 0)
    ? auth
    : null;
}
