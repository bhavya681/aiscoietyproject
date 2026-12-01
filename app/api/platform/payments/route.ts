import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import Society from "@/app/models/Society";
import User from "@/app/models/User";

interface PaymentFilter {
  societyId?: Types.ObjectId;
  userId?: Types.ObjectId;
  status?: string;
  paymentMethod?: string;
  $or?: Array<{ billNumber: { $regex: string; $options: string } } | { transactionId: { $regex: string; $options: string } }>;
  transactionId?: { $regex: string; $options: string };
  createdAt?: { $gte?: Date; $lte?: Date };
  amountPaise?: { $gte?: number; $lte?: number };
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-payments:${context.auth.userId}`,
      60,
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

    const societyId = request.nextUrl.searchParams.get("society");
    const userId = request.nextUrl.searchParams.get("user");
    const status = request.nextUrl.searchParams.get("status");
    const paymentMethod = request.nextUrl.searchParams.get("paymentMethod");
    const reference = request.nextUrl.searchParams.get("reference");
    const transactionId = request.nextUrl.searchParams.get("transactionId");
    const fromDate = request.nextUrl.searchParams.get("fromDate");
    const toDate = request.nextUrl.searchParams.get("toDate");
    const minAmount = request.nextUrl.searchParams.get("minAmount");
    const maxAmount = request.nextUrl.searchParams.get("maxAmount");

    const filter: PaymentFilter = {};
    if (societyId && isValidObjectId(societyId)) filter.societyId = new Types.ObjectId(societyId);
    if (userId && isValidObjectId(userId)) filter.userId = new Types.ObjectId(userId);
    if (status) filter.status = status;
    if (paymentMethod) filter.paymentMethod = paymentMethod;
    if (reference) filter.$or = [
      { billNumber: { $regex: reference, $options: "i" } },
      { transactionId: { $regex: reference, $options: "i" } },
    ];
    if (transactionId) filter.transactionId = { $regex: transactionId, $options: "i" };
    if (fromDate || toDate) {
      filter.createdAt = {};
      if (fromDate) filter.createdAt.$gte = new Date(fromDate);
      if (toDate) filter.createdAt.$lte = new Date(toDate);
    }
    if (minAmount || maxAmount) {
      filter.amountPaise = {};
      if (minAmount) filter.amountPaise.$gte = Math.round(parseFloat(minAmount) * 100);
      if (maxAmount) filter.amountPaise.$lte = Math.round(parseFloat(maxAmount) * 100);
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [payments, total] = await Promise.all([
      Payment.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      Payment.countDocuments(filter),
    ]);

    const societyIds = [...new Set(payments.map((p) => String(p.societyId)).filter(Boolean))];
    const userIds = [...new Set(payments.map((p) => String(p.userId)))];
    const billIds = [...new Set(payments.map((p) => String(p.billId)).filter(Boolean))];

    const [societies, members, bills, users] = await Promise.all([
      Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean(),
      Membership.find({ userId: { $in: userIds }, societyId: { $in: societyIds } }).select("userId societyId flat").lean(),
      Bill.find({ _id: { $in: billIds } }).select("_id billNumber").lean(),
      User.find({ _id: { $in: userIds } }).select("_id name email").lean(),
    ]);

    const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));
    const flatMap = new Map(members.map(m => [`${m.societyId}:${m.userId}`, m.flat]));
    const billMap = new Map(bills.map(b => [String(b._id), b.billNumber]));
    const userMap = new Map(users.map(u => [String(u._id), { name: u.name, email: u.email }]));

    const serializedPayments = payments.map((payment) => {
      const society = payment.societyId ? societyMap.get(String(payment.societyId)) : null;
      const user = userMap.get(String(payment.userId));
      const flat = payment.societyId ? flatMap.get(`${payment.societyId}:${payment.userId}`) : "—";
      const billNumber = payment.billId ? billMap.get(String(payment.billId)) || "—" : "Legacy";

      return {
        _id: String(payment._id),
        society: society ? { _id: String(payment.societyId), name: society.name, slug: society.slug } : null,
        user: user ? { _id: String(payment.userId), name: user.name, email: user.email } : null,
        flat,
        amount: formatINRFromPaise(payment.amountPaise),
        amountPaise: payment.amountPaise,
        paymentMethod: payment.paymentMethod,
        verificationStatus: payment.verificationStatus,
        verifiedBy: payment.verifiedBy ? String(payment.verifiedBy) : null,
        verifiedAt: payment.verifiedAt,
        transactionId: payment.transactionId,
        billNumber,
        status: payment.status,
        reversed: !!payment.reversedAt,
        reversedAt: payment.reversedAt,
        reversalReason: payment.reversalReason ?? "",
        reversalReference: payment.reversalReference ?? "",
        createdAt: payment.createdAt,
        paymentDate: payment.paymentDate,
      };
    });

    return apiSuccess(
      {
        payments: serializedPayments,
        total,
        page: parsed.data.page,
        limit: parsed.data.limit,
      },
      "Payments retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform payments error:", error);
    return apiError("Internal server error.", 500);
  }
}