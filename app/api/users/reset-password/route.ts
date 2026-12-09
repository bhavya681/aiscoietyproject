import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { isValidObjectId, TOKEN_COOKIE } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import { connectDB } from "@/app/lib/mongodb";
import User from "@/app/models/User";
import PasswordResetToken from "@/app/models/PasswordResetToken";
import { checkRateLimit, getClientIp } from "@/app/lib/rateLimit";
import { sendAccountEmail } from "@/app/lib/notifications";
import { NextResponse } from "next/server";

const BCRYPT_SALT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;

function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function strongEnough(password: string) {
  return password.length >= MIN_PASSWORD_LENGTH && /[A-Za-z]/.test(password) && /\d/.test(password);
}

/** Always returns the same response whether the email exists or not. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const ip = getClientIp(request.headers);
    const [ipRate, emailRate] = await Promise.all([
      checkRateLimit(`password-reset:ip:${ip}`, 20, 15 * 60 * 1000),
      checkRateLimit(`password-reset:email:${email}`, 5, 15 * 60 * 1000),
    ]);
    if (!ipRate.allowed || !emailRate.allowed) return apiError("Too many reset requests. Please try again later.", 429);
    await connectDB();
    const user = email ? await User.findOne({ email }).select("_id email") : null;
    if (user) {
      await PasswordResetToken.deleteMany({ userId: user._id, usedAt: null });
      const raw = randomBytes(32).toString("hex");
      await PasswordResetToken.create({ userId: user._id, tokenHash: hashResetToken(raw), expiresAt: new Date(Date.now() + 30 * 60 * 1000) });
      const origin = process.env.APP_URL || request.nextUrl.origin;
      await sendAccountEmail(user.email, "Reset your SocietyAI password", `Use this link within 30 minutes: ${origin}/reset-password?token=${raw}`);
    }
    return apiSuccess({}, "If an account exists for that email, a password reset link has been sent.", 200);
  } catch (error) { console.error("Forgot password error:", error); return apiError("Internal server error.", 500); }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const token = typeof body?.token === "string" ? body.token : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    if (!token || !newPassword) return apiError("Reset token and new password are required.", 400);
    if (newPassword.length > 128) return apiError("Password is too long.", 400);
    if (!strongEnough(newPassword)) return apiError("Password must be at least 8 characters and include letters and numbers.", 400);
    const rate = await checkRateLimit(`password-reset:verify:${getClientIp(request.headers)}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) return apiError("Too many reset attempts. Please try again later.", 429);
    await connectDB();
    const reset = await PasswordResetToken.findOneAndUpdate(
      { tokenHash: hashResetToken(token), usedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { new: true }
    ).lean();
    if (!reset) return apiError("This reset link is invalid or expired.", 400);
    const user = await User.findById(reset.userId);
    if (!user) return apiError("This reset link is invalid or expired.", 400);
    user.password = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    await user.save();
    await sendAccountEmail(user.email, "Your SocietyAI password was changed", "Your password was reset successfully. If you did not request this, contact your society administrator.");
    const response = NextResponse.json({ success: true, message: "Password reset successfully." }, { status: 200 });
    response.cookies.delete(TOKEN_COOKIE);
    return response;
  } catch (error) { console.error("Reset password token error:", error); return apiError("Internal server error.", 500); }
}

/**
 * Authenticated password change.
 *
 * This project has no outbound email service, so instead of a token-based
 * "forgot password" flow the signed-in resident must prove they know the
 * current password before a new one is accepted. That keeps the endpoint
 * simple and removes any need to store or email reset tokens.
 */
export async function PUT(request: NextRequest) {
  try {
    const user = await getCurrentAuthenticatedUser(request);

    if (!user) {
      return apiError("Authentication required.", 401);
    }

    if (!isValidObjectId(user.userId)) {
      return apiError("User not found.", 404);
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { currentPassword, newPassword } = body as Record<string, unknown>;

    if (typeof currentPassword !== "string" || !currentPassword) {
      return apiError("Current password is required.", 400);
    }

    if (typeof newPassword !== "string" || !newPassword) {
      return apiError("New password is required.", 400);
    }

    if (!strongEnough(newPassword)) {
      return apiError(
        `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
        400
      );
    }

    if (newPassword.length > 128) {
      return apiError("New password is too long.", 400);
    }

    await connectDB();

    const account = await User.findById(user.userId);

    if (!account) {
      return apiError("User not found.", 404);
    }

    const passwordMatches = await bcrypt.compare(
      currentPassword,
      account.password
    );

    if (!passwordMatches) {
      return apiError("Current password is incorrect.", 401);
    }

    account.password = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    account.sessionVersion = (account.sessionVersion ?? 0) + 1;

    await account.save();
    await sendAccountEmail(account.email, "Your SocietyAI password was changed", "Your password was changed successfully.");

    const response = NextResponse.json({ success: true, message: "Password updated successfully." }, { status: 200 });
    response.cookies.delete(TOKEN_COOKIE);
    return response;
  } catch (error) {
    console.error("Reset password error:", error);

    return apiError("Internal server error.", 500);
  }
}
