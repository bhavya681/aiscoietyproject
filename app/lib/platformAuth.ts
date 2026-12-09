import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";

import { apiError } from "@/app/lib/apiResponse";
import { verifyAuthToken } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { connectDB } from "@/app/lib/mongodb";
import User from "@/app/models/User";

export type PlatformAdminContext = {
  auth: {
    userId: string;
    role: "admin" | "resident";
    platformAdmin: boolean;
  };
};

export type PlatformAdminResult =
  | { ok: true; context: PlatformAdminContext }
  | { ok: false; response: ReturnType<typeof apiError> };

export async function requirePlatformAdmin(
  request: NextRequest
): Promise<PlatformAdminResult> {
  const auth = await getCurrentAuthenticatedUser(request);

  if (!auth) {
    return {
      ok: false,
      response: apiError("Authentication required.", 401),
    };
  }

  await connectDB();

  const user = await User.findById(auth.userId).select("platformAdmin").lean();

  if (!user || !user.platformAdmin) {
    return {
      ok: false,
      response: apiError("Platform admin access required.", 403),
    };
  }

  return {
    ok: true,
    context: {
      auth: {
        userId: auth.userId,
        role: auth.role,
        platformAdmin: true,
      },
    },
  };
}

// Server component compatible version using next/headers
async function getServerRequestToken(): Promise<string | undefined> {
  const headerStore = await headers();
  const cookieStore = await cookies();

  const authorization = headerStore.get("authorization");
  const bearer = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : undefined;

  return bearer || cookieStore.get("token")?.value;
}

async function getServerAuthenticatedUser(): Promise<{
  userId: string;
  role: "admin" | "resident";
  platformAdmin?: boolean;
} | null> {
  const token = await getServerRequestToken();
  const auth = verifyAuthToken(token);
  if (!auth) return null;

  await connectDB();
  const account = await User.findById(auth.userId).select("sessionVersion").lean();
  if (!account || Number(account.sessionVersion ?? 0) !== Number(auth.sessionVersion ?? 0)) {
    return null;
  }

  return auth;
}

export async function requirePlatformAdminOrRedirect(): Promise<PlatformAdminContext["auth"]> {
  const auth = await getServerAuthenticatedUser();

  if (!auth) {
    redirect("/login?redirect=/main-admin");
  }

  await connectDB();

  const user = await User.findById(auth.userId).select("platformAdmin").lean();

  if (!user || !user.platformAdmin) {
    redirect("/main-admin?error=unauthorized");
  }

  return {
    userId: auth.userId,
    role: auth.role,
    platformAdmin: true,
  };
}

export async function getPlatformAdminContext(
  request: NextRequest
): Promise<PlatformAdminResult> {
  return requirePlatformAdmin(request);
}
