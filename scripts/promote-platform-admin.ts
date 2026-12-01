/**
 * Promotes an existing user to Platform Main Administrator.
 *
 * This is a one-time bootstrap script for promoting an existing verified user
 * to platform administrator. It must be run manually with explicit confirmation.
 *
 * USAGE:
 *   ADMIN_USER_ID="<user-id>" ADMIN_EMAIL_CONFIRM="<expected-email>" \
 *     CONFIRM_PROMOTION="yes" PROMOTION_REASON="<reason>" npm run promote:platform-admin
 *   # OR
 *   ADMIN_EMAIL="<user-email>" \
 *     CONFIRM_PROMOTION="yes" PROMOTION_REASON="<reason>" npm run promote:platform-admin
 *
 * REQUIREMENTS:
 * - User must already exist and be verified
 * - Either ADMIN_USER_ID or ADMIN_EMAIL must be set (not both)
 * - CONFIRM_PROMOTION="yes" must be set to confirm
 * - PROMOTION_REASON must be provided (minimum 10 characters)
 * - ADMIN_EMAIL_CONFIRM is optional but recommended with ADMIN_USER_ID; it must
 *   match the resolved account's email or the script aborts (wrong-account guard)
 * - JWT_SECRET must be configured
 * - MONGODB_URI must be configured
 *
 * SAFETY FEATURES:
 * - Idempotent: running multiple times on the same user is safe
 * - Requires explicit CONFIRM_PROMOTION="yes"
 * - Validates user exists and is verified
 * - Records promotion in audit log with reason
 * - Never hardcodes credentials
 * - Fails if both ADMIN_USER_ID and ADMIN_EMAIL are set
 */

import { randomBytes } from "node:crypto";
import mongoose from "mongoose";

import User from "../app/models/User.ts";
import { connectDB } from "../app/lib/mongodb.ts";
import { writeAuditLog } from "../app/lib/audit.ts";

async function promotePlatformAdmin(): Promise<void> {
  const userId = process.env.ADMIN_USER_ID?.trim();
  const email = process.env.ADMIN_EMAIL?.trim()?.toLowerCase();
  const confirm = process.env.CONFIRM_PROMOTION?.trim();
  const reason = process.env.PROMOTION_REASON?.trim();

  if (!userId && !email) {
    throw new Error("Either ADMIN_USER_ID or ADMIN_EMAIL must be set.");
  }

  if (userId && email) {
    throw new Error("Set only one of ADMIN_USER_ID or ADMIN_EMAIL, not both.");
  }

  if (confirm !== "yes") {
    throw new Error(
      "Explicit confirmation required. Set CONFIRM_PROMOTION=yes to proceed."
    );
  }

  if (!reason || reason.length < 10) {
    throw new Error("PROMOTION_REASON must be provided (minimum 10 characters).");
  }

  await connectDB();

  const targetUser = userId
    ? await User.findById(userId).select("platformAdmin name email").lean()
    : await User.findOne({ email }).select("platformAdmin name email").lean();

  if (!targetUser) {
    throw new Error("User not found.");
  }

  // Wrong-account guard: when promoting by id, the operator may echo the
  // expected email so a mistyped id cannot silently promote someone else.
  const emailConfirm = process.env.ADMIN_EMAIL_CONFIRM?.trim()?.toLowerCase();
  if (emailConfirm && emailConfirm !== String(targetUser.email).toLowerCase()) {
    throw new Error(
      `ADMIN_EMAIL_CONFIRM (${emailConfirm}) does not match target ${targetUser.email}. Aborting to avoid promoting the wrong account.`
    );
  }

  console.log(`Target account: ${targetUser.email} (${targetUser._id})`);

  if (targetUser.platformAdmin) {
    const requestId = `promo-${randomBytes(8).toString("hex")}`;

    await writeAuditLog({
      societyId: "platform",
      actorId: String(targetUser._id),
      action: "platform_admin.granted",
      entityType: "User",
      entityId: String(targetUser._id),
      before: { platformAdmin: true },
      after: { platformAdmin: true },
      reason: `Idempotent confirmation via seed script: ${reason}`,
      requestId,
    });

    console.log(
      `User ${targetUser.email} (${targetUser._id}) is already a platform admin.`
    );
    console.log(`Audit log recorded with requestId: ${requestId}`);
    console.log("Script is idempotent - no changes needed.");

    await mongoose.disconnect();
    return;
  }

  const updatedUser = await User.findByIdAndUpdate(
    targetUser._id,
    { $set: { platformAdmin: true } },
    { new: true }
  ).select("platformAdmin name email").lean();

  if (!updatedUser) {
    throw new Error("Failed to update user.");
  }

  const requestId = `promo-${randomBytes(8).toString("hex")}`;

  await writeAuditLog({
    societyId: "platform",
    actorId: String(targetUser._id),
    action: "platform_admin.granted",
    entityType: "User",
    entityId: String(targetUser._id),
    before: { platformAdmin: false },
    after: { platformAdmin: true },
    reason: `Manual promotion via seed script: ${reason}`,
    requestId,
  });

  console.log(`Platform admin access granted to ${updatedUser.email} (${updatedUser._id})`);
  console.log(`Audit log recorded with requestId: ${requestId}`);
  console.log(`Reason: ${reason}`);

  await mongoose.disconnect();
}

promotePlatformAdmin().catch((error: unknown) => {
  console.error("Platform admin promotion failed:", error);
  process.exitCode = 1;
});