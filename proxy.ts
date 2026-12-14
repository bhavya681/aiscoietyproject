import { NextResponse, type NextRequest } from "next/server";

import { getRequestToken, verifyAuthToken } from "./app/lib/auth";

/**
 * Authentication boundary (Next.js 16 `proxy` convention).
 *
 * Responsibilities:
 *  - let CORS preflight requests through without requiring a session
 *  - reject protected API routes without a valid JWT (401)
 *  - redirect signed-out users away from private pages to /login
 *  - keep already-authenticated users out of /login and /signup
 *
 * Authorization (ownership checks, admin checks) is still enforced inside each
 * route handler, so this file is a fast first gate and not the only gate.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Preflight requests never carry credentials. Route handlers answer them
  // with 204; the CORS headers themselves come from next.config.ts.
  if (request.method === "OPTIONS" && pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // Route handlers still enforce their own authorization. This perimeter
  // prevents a newly added API route from accidentally being reachable
  // without authentication simply because it was omitted from this list.
  // Cron handlers use CRON_SECRET instead of a user JWT and validate it in the
  // handler itself.
  if (pathname.startsWith("/api/cron/")) {
    return NextResponse.next();
  }

  const isPublicApi =
    (pathname === "/api/users/login" && request.method === "POST") ||
    (pathname === "/api/users/signup" && request.method === "POST") ||
    (pathname === "/api/users/logout" && request.method === "POST") ||
    (pathname === "/api/users/reset-password" &&
      (request.method === "POST" || request.method === "PATCH")) ||
    (pathname === "/api/societies/join" && request.method === "GET");

  if (isPublicApi) {
    return NextResponse.next();
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 1_048_576) {
    return NextResponse.json(
      { success: false, message: "Request body is too large." },
      { status: 413 }
    );
  }

  const user = verifyAuthToken(getRequestToken(request));

  // Password recovery starts unauthenticated; the PATCH handler validates the
  // single-use token itself.
  if (pathname === "/api/users/reset-password" && (request.method === "POST" || request.method === "PATCH")) {
    return NextResponse.next();
  }

  // A signed-in user has no reason to see the login or signup screen.
  if (pathname === "/login" || pathname === "/signup") {
    return user
      ? NextResponse.redirect(new URL("/dashboard", request.url))
      : NextResponse.next();
  }

  if (!user) {
    // API consumers get JSON, browsers get a redirect to the login page.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    const loginUrl = new URL("/login", request.url);

    loginUrl.searchParams.set("next", pathname);

    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // The matcher values must be literals: Next.js parses this statically at
  // build time, so it cannot reference a spread of other constants.
  matcher: [
    // All API routes are checked here; public exceptions are explicit above.
    "/api/:path*",
    // Protected pages
    "/dashboard/:path*",
    "/maintenance/:path*",
    "/profile/:path*",
    "/my-flats/:path*",
    "/society-management/:path*",
    "/societies",
    "/societies/:path*",
    "/admin/:path*",
    "/security-watchmen/:path*",
    "/watchman/:path*",
    "/security-visitors/:path*",
    "/ai/:path*",
    // Public auth pages
    "/login",
    "/signup",
  ],
};
