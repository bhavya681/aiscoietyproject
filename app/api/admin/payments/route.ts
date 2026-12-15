import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requireSocietyPermission } from "@/app/lib/society";
import { formatINRFromPaise } from "@/app/lib/money";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import User from "@/app/models/User";

/** Lists payments belonging only to the active society. */
export async function GET(request: NextRequest) {
  try {
    const gate = await requireSocietyPermission(request, "view_financials");
    if (!gate.ok) return gate.response;

    const { context } = gate;
    const rate = await checkRateLimit(`admin-payments:${context.auth.userId}`, 60, 60 * 1000);
    if (!rate.allowed) return apiError("Too many requests. Please try again later.", 429);

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);
    if (!parsed.success) return apiError("Invalid pagination parameters.", 400);

    const status = request.nextUrl.searchParams.get("status");
    const paymentMethod = request.nextUrl.searchParams.get("paymentMethod");
    const reference = request.nextUrl.searchParams.get("reference");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");

    const filter: Record<string, unknown> = { societyId: context.societyId };
    if (status) filter.status = status;
    if (paymentMethod) filter.paymentMethod = paymentMethod;
    if (reference) {
      filter.$or = [
        { transactionId: { $regex: reference, $options: "i" } },
      ];
    }
    if (fromDate || toDate) {
      const createdAt: Record<string, Date> = {};
      if (fromDate && !Number.isNaN(Date.parse(fromDate))) createdAt.$gte = new Date(fromDate);
      if (toDate && !Number.isNaN(Date.parse(toDate))) createdAt.$lte = new Date(toDate);
      if (Object.keys(createdAt).length) filter.createdAt = createdAt;
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;
    const [payments, total] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parsed.data.limit).lean(),
      Payment.countDocuments(filter),
    ]);

    const userIds = [...new Set(payments.map((payment) => String(payment.userId)))];
    const billIds = [...new Set(payments.map((payment) => String(payment.billId)).filter(isValidObjectId))];
    const [users, bills, memberships] = await Promise.all([
      User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
      Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
      Membership.find({ userId: { $in: userIds }, societyId: context.societyId }).select("userId flat").lean(),
    ]);

    const userMap = new Map(users.map((user) => [String(user._id), { _id: String(user._id), name: user.name, email: user.email }]));
    const billMap = new Map(bills.map((bill) => [String(bill._id), bill.billNumber]));
    const flatMap = new Map(memberships.map((membership) => [String(membership.userId), membership.flat ?? ""]));

    const serialized = payments.map((payment) => ({
      _id: String(payment._id),
      society: {
        _id: context.societyId,
        name: context.society.name,
        slug: context.society.slug,
      },
      user: userMap.get(String(payment.userId)) ?? null,
      flat: flatMap.get(String(payment.userId)) ?? "",
      amount: formatINRFromPaise(Number(payment.amountPaise ?? 0)),
      amountPaise: Number(payment.amountPaise ?? 0),
      paymentMethod: payment.paymentMethod ?? "",
      verificationStatus: payment.verificationStatus ?? "unverified",
      verifiedBy: payment.verifiedBy ? String(payment.verifiedBy) : null,
      verifiedAt: payment.verifiedAt ?? null,
      transactionId: payment.transactionId ?? null,
      billNumber: payment.billId ? billMap.get(String(payment.billId)) ?? "" : "Legacy",
      status: payment.status ?? "pending",
      reversed: Boolean(payment.reversedAt),
      reversedAt: payment.reversedAt ?? null,
      reversalReason: payment.reversalReason ?? "",
      reversalReference: payment.reversalReference ?? "",
      createdAt: payment.createdAt,
      paymentDate: payment.paymentDate,
    }));

    return apiSuccess(
      { payments: serialized, total, page: parsed.data.page, limit: parsed.data.limit },
      "Society payments retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Admin payments error:", error);
    return apiError("Internal server error.", 500);
  }
}
