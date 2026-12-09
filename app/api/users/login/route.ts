import bcrypt from "bcryptjs";
import { NextResponse, type NextRequest } from "next/server";

import { apiError } from "@/app/lib/apiResponse";
import { signAuthToken, TOKEN_COOKIE } from "@/app/lib/auth";
import { connectDB } from "@/app/lib/mongodb";
import { getSocietySummaries } from "@/app/lib/society";
import User from "@/app/models/User";
import { checkRateLimit, getClientIp } from "@/app/lib/rateLimit";

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { email, password } = body as Record<string, unknown>;

    if (typeof email !== "string" || typeof password !== "string") {
      return apiError("Email and password are required.", 400);
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedEmail.length > 254 || password.length > 128) {
      return apiError("Invalid email or password.", 401);
    }

    const ip = getClientIp(request.headers);
    const [ipRate, emailRate] = await Promise.all([
      checkRateLimit(`login:ip:${ip}`, 30, 15 * 60 * 1000),
      checkRateLimit(`login:email:${normalizedEmail}`, 12, 15 * 60 * 1000),
    ]);

    if (!ipRate.allowed || !emailRate.allowed) {
      return apiError("Too many login attempts. Please try again later.", 429);
    }

    const user = await User.findOne({ email: normalizedEmail });

    // Same message for "no such user" and "wrong password" so the endpoint
    // cannot be used to enumerate registered email addresses.
    if (!user) {
      return apiError("Invalid email or password.", 401);
    }

    const passwordMatches = await bcrypt.compare(password, user.password);

    if (!passwordMatches) {
      return apiError("Invalid email or password.", 401);
    }

    const societies = await getSocietySummaries(user._id.toString());
    const activeMemberships = societies.filter((society) => society.status !== "invited");
    const activeSociety =
      activeMemberships.find(
        (society) => society._id === user.activeSocietyId?.toString()
      ) ??
      activeMemberships.find((society) => society.role === "owner" || society.role === "admin") ??
      activeMemberships[0] ??
      null;

    if (activeSociety?._id !== user.activeSocietyId?.toString()) {
      user.activeSocietyId = activeSociety?._id ?? null;
      await user.save();
    }

    const token = signAuthToken({
      userId: user._id.toString(),
      role: user.role,
      sessionVersion: user.sessionVersion ?? 0,
    });

    /**
     * Native clients cannot rely on Set-Cookie or a browser cookie jar, so they
     * receive the token in the body and send it back as a Bearer header.
     * Browsers never send this header, which keeps the httpOnly cookie as the
     * only browser session mechanism.
     */
    const isMobileClient =
      request.headers.get("x-client-platform") === "mobile";

    const response = NextResponse.json(
      {
        success: true,
        message: "Successfully logged in.",
        ...(isMobileClient ? { token } : {}),
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          activeSocietyId: user.activeSocietyId?.toString() ?? null,
          activeSociety,
          societies,
        },
      },
      { status: 200 }
    );

    response.cookies.set(TOKEN_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);

    return apiError("Internal server error.", 500);
  }
}
