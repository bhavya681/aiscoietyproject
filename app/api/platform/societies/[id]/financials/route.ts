import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestWaiver from "@/app/models/InterestWaiver";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-society-financials:${context.auth.userId}`,
      60,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return apiError("Invalid society ID.", 400);
    }

    const societyObjectId = new Types.ObjectId(id);

    const query = Object.fromEntries(request.nextUrl.searchParams.entries());
    const parsed = paginationSchema.safeParse(query);

    if (!parsed.success) {
      return apiError("Invalid pagination parameters.", 400);
    }

    const billingPeriod = request.nextUrl.searchParams.get("billingPeriod");
    const status = request.nextUrl.searchParams.get("status");

    const filter: Record<string, unknown> = { societyId: societyObjectId };
    if (billingPeriod) filter.billingPeriod = billingPeriod;
    if (status) filter.status = status;

    const skip = (parsed.data.page - 1) * parsed.data.limit;

    const [bills, total] = await Promise.all([
      Bill.find(filter)
        .sort({ dueDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      Bill.countDocuments(filter),
    ]);

    const userIds = [...new Set(bills.map((b) => String(b.userId)))];
    const members = await Membership.find({ userId: { $in: userIds }, societyId: societyObjectId })
      .select("userId flat")
      .lean();
    const flatMap = new Map(members.map((m) => [String(m.userId), m.flat]));

    const serializedBills = bills.map((bill) => {
      const interestDuePaise = Math.max(
        0,
        bill.interestPaise - bill.paidInterestPaise - bill.waivedInterestPaise
      );
      return {
        _id: String(bill._id),
        billNumber: bill.billNumber,
        billingPeriod: bill.billingPeriod,
        financialYear: bill.financialYear,
        issueDate: bill.issueDate,
        dueDate: bill.dueDate,
        flat: flatMap.get(String(bill.userId)) || "—",
        principal: formatINRFromPaise(bill.principalPaise),
        interest: formatINRFromPaise(bill.interestPaise),
        paidPrincipal: formatINRFromPaise(bill.paidPrincipalPaise),
        paidInterest: formatINRFromPaise(bill.paidInterestPaise),
        waivedInterest: formatINRFromPaise(bill.waivedInterestPaise),
        interestDue: formatINRFromPaise(interestDuePaise),
        outstanding: formatINRFromPaise(bill.outstandingPaise),
        totalPayable: formatINRFromPaise(bill.totalPayablePaise),
        status: bill.status,
        paymentStatus: bill.paymentStatus,
        source: bill.source,
        createdAt: bill.createdAt,
      };
    });

    return apiSuccess(
      {
        bills: serializedBills,
        total,
        page: parsed.data.page,
        limit: parsed.data.limit,
      },
      "Society bills retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform society financials error:", error);
    return apiError("Internal server error.", 500);
  }
}