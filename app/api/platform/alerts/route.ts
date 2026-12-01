import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import AuditLog from "@/app/models/AuditLog";
import Bill from "@/app/models/Bill";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestWaiver from "@/app/models/InterestWaiver";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-alerts:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const severity = request.nextUrl.searchParams.get("severity");
    const category = request.nextUrl.searchParams.get("category");
    const acknowledged = request.nextUrl.searchParams.get("acknowledged");

    const alerts: Array<{
      id: string;
      severity: "critical" | "warning" | "info";
      category: string;
      title: string;
      description: string;
      societyId?: string;
      societyName?: string;
      relatedEntityType?: string;
      relatedEntityId?: string;
      createdAt: Date;
      acknowledged: boolean;
    }> = [];

    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      failedPayments,
      suspiciousReversals,
      failedInterestCalcs,
      excessiveWaivers,
      duplicateBills,
      paymentReconciliationMismatches,
      societySuspensions,
      platformAdminChanges,
      dbErrors,
    ] = await Promise.all([
      Payment.countDocuments({
        status: "failed",
        createdAt: { $gte: oneDayAgo },
      }),
      PaymentAllocation.countDocuments({
        reversedAt: { $gte: oneDayAgo },
      }),
      InterestCalculation.countDocuments({
        status: "superseded",
        calculationTimestamp: { $gte: sevenDaysAgo },
      }),
      InterestWaiver.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: "$societyId", count: { $sum: 1 }, total: { $sum: "$amountPaise" } } },
        { $match: { count: { $gte: 10 } } },
      ]),
      Bill.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: { societyId: "$societyId", userId: "$userId", billingPeriod: "$billingPeriod" }, count: { $sum: 1 } } },
        { $match: { count: { $gte: 2 } } },
      ]),
      Payment.aggregate([
        { $match: { status: "success", createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: "$billId", count: { $sum: 1 } } },
        { $match: { count: { $gte: 2 } } },
      ]),
      AuditLog.countDocuments({
        action: "society.suspended",
        createdAt: { $gte: sevenDaysAgo },
      }),
      AuditLog.countDocuments({
        action: { $in: ["platform_admin.granted", "platform_admin.revoked"] },
        createdAt: { $gte: sevenDaysAgo },
      }),
      AuditLog.countDocuments({
        action: { $regex: "error|failed", $options: "i" },
        createdAt: { $gte: oneDayAgo },
      }),
    ]);

    if (failedPayments > 0) {
      alerts.push({
        id: `alert-failed-payments-${now.getTime()}`,
        severity: failedPayments > 10 ? "critical" : "warning",
        category: "payments",
        title: `${failedPayments} failed payment${failedPayments > 1 ? "s" : ""} in 24h`,
        description: `Monitor payment failures across societies. Consider investigating payment gateway issues.`,
        relatedEntityType: "Payment",
        createdAt: oneDayAgo,
        acknowledged: false,
      });
    }

    if (suspiciousReversals > 0) {
      alerts.push({
        id: `alert-reversals-${now.getTime()}`,
        severity: "warning",
        category: "reversals",
        title: `${suspiciousReversals} payment reversal${suspiciousReversals > 1 ? "s" : ""} in 24h`,
        description: `Unusual reversal activity detected. Review for potential fraud or errors.`,
        relatedEntityType: "PaymentAllocation",
        createdAt: oneDayAgo,
        acknowledged: false,
      });
    }

    if (failedInterestCalcs > 0) {
      alerts.push({
        id: `alert-interest-failed-${now.getTime()}`,
        severity: "warning",
        category: "interest",
        title: `${failedInterestCalcs} superseded interest calculation${failedInterestCalcs > 1 ? "s" : ""} in 7d`,
        description: `Multiple interest recalculations may indicate configuration issues.`,
        relatedEntityType: "InterestCalculation",
        createdAt: sevenDaysAgo,
        acknowledged: false,
      });
    }

    if (excessiveWaivers.length > 0) {
      for (const w of excessiveWaivers) {
        const society = await Society.findById(w._id).select("name slug").lean();
        alerts.push({
          id: `alert-waivers-${w._id}-${now.getTime()}`,
          severity: "warning",
          category: "waivers",
          title: `Excessive waivers in ${society?.name || "Unknown"}`,
          description: `${w.count} waivers totaling ${formatINRFromPaise(w.total)} in 7 days. Review waiver approvals.`,
          societyId: String(w._id),
          societyName: society?.name,
          relatedEntityType: "InterestWaiver",
          createdAt: sevenDaysAgo,
          acknowledged: false,
        });
      }
    }

    if (duplicateBills.length > 0) {
      alerts.push({
        id: `alert-duplicate-bills-${now.getTime()}`,
        severity: "critical",
        category: "billing",
        title: `${duplicateBills.length} potential duplicate bill${duplicateBills.length > 1 ? "s" : ""} detected`,
        description: `Multiple bills found for same society/user/period. Investigate billing generation.`,
        relatedEntityType: "Bill",
        createdAt: sevenDaysAgo,
        acknowledged: false,
      });
    }

    if (paymentReconciliationMismatches.length > 0) {
      alerts.push({
        id: `alert-reconciliation-${now.getTime()}`,
        severity: "critical",
        category: "payments",
        title: `${paymentReconciliationMismatches.length} payment reconciliation mismatch${paymentReconciliationMismatches.length > 1 ? "es" : ""}`,
        description: `Multiple payments allocated to same bill. Review payment allocations.`,
        relatedEntityType: "Payment",
        createdAt: sevenDaysAgo,
        acknowledged: false,
      });
    }

    if (societySuspensions > 0) {
      alerts.push({
        id: `alert-society-suspended-${now.getTime()}`,
        severity: "info",
        category: "societies",
        title: `${societySuspensions} society suspension${societySuspensions > 1 ? "s" : ""} in 7d`,
        description: `Society suspension events recorded. Review audit logs for details.`,
        relatedEntityType: "Society",
        createdAt: sevenDaysAgo,
        acknowledged: false,
      });
    }

    if (platformAdminChanges > 0) {
      alerts.push({
        id: `alert-platform-admin-${now.getTime()}`,
        severity: "critical",
        category: "security",
        title: `${platformAdminChanges} platform admin change${platformAdminChanges > 1 ? "s" : ""} in 7d`,
        description: `Platform administrator privileges were modified. Verify all changes are authorized.`,
        relatedEntityType: "User",
        createdAt: sevenDaysAgo,
        acknowledged: false,
      });
    }

    if (dbErrors > 0) {
      alerts.push({
        id: `alert-db-errors-${now.getTime()}`,
        severity: "critical",
        category: "system",
        title: `${dbErrors} database error${dbErrors > 1 ? "s" : ""} logged in 24h`,
        description: `System errors detected in audit logs. Check application logs.`,
        relatedEntityType: "AuditLog",
        createdAt: oneDayAgo,
        acknowledged: false,
      });
    }

    let filteredAlerts = alerts;
    if (severity) filteredAlerts = filteredAlerts.filter(a => a.severity === severity);
    if (category) filteredAlerts = filteredAlerts.filter(a => a.category === category);
    if (acknowledged === "true") filteredAlerts = filteredAlerts.filter(a => a.acknowledged);
    if (acknowledged === "false") filteredAlerts = filteredAlerts.filter(a => !a.acknowledged);

    filteredAlerts.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = filteredAlerts.length;
    const skip = (parsed.data.page - 1) * parsed.data.limit;
    const paginatedAlerts = filteredAlerts.slice(skip, skip + parsed.data.limit);

    return apiSuccess(
      {
        alerts: {
          list: paginatedAlerts,
          total,
          page: parsed.data.page,
          limit: parsed.data.limit,
        },
        summary: {
          critical: alerts.filter(a => a.severity === "critical").length,
          warning: alerts.filter(a => a.severity === "warning").length,
          info: alerts.filter(a => a.severity === "info").length,
        },
      },
      "Alerts retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform alerts error:", error);
    return apiError("Internal server error.", 500);
  }
}