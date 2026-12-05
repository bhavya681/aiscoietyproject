import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { isValidObjectId } from "@/app/lib/auth";
import { paginationSchema } from "@/app/lib/validation";
import { formatINRFromPaise } from "@/app/lib/money";
import { Types } from "mongoose";
import Bill from "@/app/models/Bill";
import FinancialPeriod from "@/app/models/FinancialPeriod";
import InterestCalculation from "@/app/models/InterestCalculation";
import InterestWaiver from "@/app/models/InterestWaiver";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import OverrideRequest from "@/app/models/OverrideRequest";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";
import Society from "@/app/models/Society";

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

    const society = await Society.findById(societyObjectId).select("_id name slug").lean();
    if (!society) {
      return apiError("Society not found.", 404);
    }

    const [periods, overrideRequests] = await Promise.all([
      FinancialPeriod.find({ societyId: societyObjectId })
        .sort({ financialYear: -1, month: -1 })
        .lean(),
      OverrideRequest.find({ societyId: societyObjectId })
        .populate("requestedBy", "name email")
        .populate("reviewedBy", "name email")
        .populate("financialPeriodId", "financialYear month periodStart periodEnd status")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return apiSuccess(
      {
        society: {
          _id: String(society._id),
          name: society.name,
          slug: society.slug,
        },
        periods,
        overrideRequests,
      },
      "Society financial data retrieved successfully.",
      200
    );
  } catch (error) {
    console.error("Platform society financials error:", error);
    return apiError("Internal server error.", 500);
  }
}