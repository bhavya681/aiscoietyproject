import jwt from "jsonwebtoken";
import type { NextRequest } from "next/server";

export const TOKEN_COOKIE = "token";

const JWT_ISSUER = process.env.JWT_ISSUER?.trim() || "society-ai";
const JWT_AUDIENCE = process.env.JWT_AUDIENCE?.trim() || "society-ai-api";

export type AuthRole = "admin" | "resident";

/**
 * The identity carried by a verified JWT.
 *
 * This is the ONLY source of truth for "who is asking". Route handlers must
 * never take a user id from the request body or query string.
 */
export type AuthUser = {
  userId: string;
  role: AuthRole;
  platformAdmin?: boolean;
  /**
   * Present only when the caller has an active society (set by the AI chat
   * route). Tools use it to scope reads to that society. It is never read from
   * the JWT because a resident can switch societies without re-authenticating.
   */
  societyId?: string;
  societyRole?:
    | "owner"
    | "admin"
    | "chairman"
    | "secretary"
    | "treasurer"
    | "accountant"
    | "internal_auditor"
    | "external_auditor"
    | "watchman"
    | "resident";
  sessionVersion?: number;
};

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    // Never fall back to an empty/guessed secret.
    throw new Error("JWT_SECRET is not defined");
  }

  return secret;
}

/** "7d" | "24h" | number (seconds). Defaults to 7 days. */
function getJwtExpiresIn(): jwt.SignOptions["expiresIn"] {
  const configured = process.env.JWT_EXPIRES_IN?.trim();

  if (!configured) {
    return "7d";
  }

  // A bare number is treated as seconds; anything else is passed through so
  // jsonwebtoken can validate the format ("7d", "12h", ...).
  if (/^\d+$/.test(configured)) {
    return Number(configured);
  }

  return configured as jwt.SignOptions["expiresIn"];
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    { userId: user.userId, role: user.role, platformAdmin: user.platformAdmin ?? false, sessionVersion: user.sessionVersion ?? 0 },
    getJwtSecret(),
    {
      expiresIn: getJwtExpiresIn(),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithm: "HS256",
    }
  );
}

/**
 * Verifies a raw JWT and returns its payload.
 *
 * @returns the decoded identity, or `null` when the token is missing,
 * malformed, expired or signed with a different secret.
 */
export function verifyAuthToken(token: string | undefined): AuthUser | null {
  if (!token) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    if (
      typeof decoded === "string" ||
      typeof decoded.userId !== "string" ||
      (decoded.role !== "admin" && decoded.role !== "resident")
    ) {
      return null;
    }

    return {
      userId: decoded.userId,
      role: decoded.role,
      platformAdmin: Boolean(decoded.platformAdmin),
      sessionVersion: typeof decoded.sessionVersion === "number" ? decoded.sessionVersion : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Reads the JWT from the request.
 *
 * Browsers use the httpOnly `token` cookie, while native clients (React
 * Native, Expo) send `Authorization: Bearer <token>` because they cannot rely
 * on cookie jars. Both are validated by the same `verifyAuthToken`, so the
 * rest of the API only sees a verified identity.
 */
export function getRequestToken(request: NextRequest): string | undefined {
  const authorization = request.headers.get("authorization");
  const bearer = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : undefined;

  return bearer || request.cookies.get(TOKEN_COOKIE)?.value;
}

/**
 * Resolves the authenticated user for an incoming request by verifying the
 * Bearer token or the httpOnly cookie. Returns `null` for missing or invalid
 * tokens.
 */
export function getAuthenticatedUser(request: NextRequest): AuthUser | null {
  return verifyAuthToken(getRequestToken(request));
}

export function isValidObjectId(id: string): boolean {
  return /^[0-9a-fA-F]{24}$/.test(id);
}
