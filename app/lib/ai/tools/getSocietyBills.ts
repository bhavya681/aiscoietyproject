import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { connectDB } from "@/app/lib/mongodb";
import Bill from "@/app/models/Bill";
import Society from "@/app/models/Society";
import { formatINRFromPaise } from "@/app/lib/money";
import { getToolUser } from "../toolContext";

export const getSocietyBillsTool = tool(
  async (_input, config) => {
    const user = getToolUser(config);

    if (!user) {
      return {
        success: false as const,
        error: "UNAUTHORIZED",
        message: "No authenticated user was supplied to this tool.",
      };
    }

    if (user.societyRole !== "owner" && user.societyRole !== "admin") {
      return {
        success: false as const,
        error: "FORBIDDEN",
        message: "Only society admins can view all bills.",
      };
    }

    await connectDB();

    const bills = await Bill.find({
      societyId: user.societyId,
    })
      .sort({ dueDate: -1, createdAt: -1 })
      .lean();

    const totalBilled = bills.reduce(
      (sum, b) => sum + Number(b.totalPayablePaise ?? 0),
      0
    );
    const totalCollected = bills.reduce(
      (sum, b) =>
        sum +
        Number(b.paidPrincipalPaise ?? 0) +
        Number(b.paidInterestPaise ?? 0) +
        Number(b.paidPenaltyPaise ?? 0),
      0
    );
    const totalOutstanding = bills.reduce(
      (sum, b) => sum + Number(b.outstandingPaise ?? 0),
      0
    );

    return {
      success: true as const,
      societyId: user.societyId,
      totalBilled,
      totalCollected,
      totalOutstanding,
      count: bills.length,
      currency: "INR",
      bills: bills.map((b) => ({
        billId: b._id.toString(),
        billNumber: b.billNumber,
        billingPeriod: b.billingPeriod,
        flat: b.flat || "—",
        amount: formatINRFromPaise(Number(b.totalPayablePaise ?? 0)),
        dueDate: b.dueDate?.toISOString() ?? null,
        reason: b.reason || "—",
        status: b.status,
        paymentStatus: b.paymentStatus,
      })),
    };
  },
  {
    name: "get_society_bills",
    description:
      "Get all bills for the signed-in society (admin only). Returns every bill " +
      "with amount, due date, reason, status, plus totals for billed, collected " +
      "and outstanding. Use for questions like 'show all bills' or 'total amount " +
      "outstanding for this society'.",
    schema: z.object({}),
  }
);

export const getSocietyChartDataTool = tool(
  async (_input, config) => {
    const user = getToolUser(config);

    if (!user) {
      return {
        success: false as const,
        error: "UNAUTHORIZED",
        message: "No authenticated user was supplied to this tool.",
      };
    }

    if (user.societyRole !== "owner" && user.societyRole !== "admin") {
      return {
        success: false as const,
        error: "FORBIDDEN",
        message: "Only society admins can view chart data.",
      };
    }

    await connectDB();

    const bills = await Bill.aggregate([
      { $match: { societyId: user.societyId } },
      {
        $group: {
          _id: "$billingPeriod",
          billed: {
            $sum: {
              $add: [
                { $ifNull: ["$principalPaise", 0] },
                { $ifNull: ["$interestPaise", 0] },
                { $ifNull: ["$penaltyPaise", 0] },
              ],
            },
          },
          collected: {
            $sum: {
              $add: [
                { $ifNull: ["$paidPrincipalPaise", 0] },
                { $ifNull: ["$paidInterestPaise", 0] },
                { $ifNull: ["$paidPenaltyPaise", 0] },
              ],
            },
          },
          outstanding: {
            $sum: { $ifNull: ["$outstandingPaise", 0] },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const points = bills.map((row) => ({
      period: String(row._id ?? ""),
      billed: Number(row.billed ?? 0),
      collected: Number(row.collected ?? 0),
      outstanding: Number(row.outstanding ?? 0),
    }));

    const totals = points.reduce(
      (acc, p) => ({
        billed: acc.billed + p.billed,
        collected: acc.collected + p.collected,
        outstanding: acc.outstanding + p.outstanding,
      }),
      { billed: 0, collected: 0, outstanding: 0 }
    );

    return {
      success: true as const,
      societyId: user.societyId,
      points,
      totals,
      incoming: totals.billed,
      outgoing: totals.collected,
      positive: totals.collected,
      negative: totals.outstanding,
      currency: "INR",
    };
  },
  {
    name: "get_society_chart_data",
    description:
      "Get society financial chart data (admin only). Returns per-period billed, " +
      "collected and outstanding amounts, plus totals for incoming, outgoing, " +
      "positive and negative. Use for questions like 'show financial charts' or " +
      "'total incoming and outgoing for this society'.",
    schema: z.object({}),
  }
);

export const generateSocietyBillTool = tool(
  async (
    { amount, dueDate, reason, billingPeriod },
    config
  ): Promise<unknown> => {
    const user = getToolUser(config);

    if (!user) {
      return {
        success: false as const,
        error: "UNAUTHORIZED",
        message: "No authenticated user was supplied to this tool.",
      };
    }

    if (user.societyRole !== "owner" && user.societyRole !== "admin") {
      return {
        success: false as const,
        error: "FORBIDDEN",
        message: "Only society admins can generate bills.",
      };
    }

    if (typeof amount !== "number" || amount <= 0) {
      return {
        success: false as const,
        error: "INVALID_INPUT",
        message: "Amount must be a number greater than zero.",
      };
    }

    if (typeof dueDate !== "string" || Number.isNaN(Date.parse(dueDate))) {
      return {
        success: false as const,
        error: "INVALID_INPUT",
        message: "A valid due date is required.",
      };
    }

    if (typeof reason !== "string" || !reason.trim()) {
      return {
        success: false as const,
        error: "INVALID_INPUT",
        message: "Reason is required.",
      };
    }

    await connectDB();

    if (!user.societyId) {
      return { success: false as const, error: "NO_SOCIETY", message: "No active society selected." };
    }

    const society = await Society.findById(user.societyId).select("slug").lean();
    const societySlug = (society as { slug?: string } | null)?.slug ?? "";

    const { isPeriodLocked } = await import("@/app/lib/financialPeriodLocking");
    const period = billingPeriod ?? new Date().toISOString().slice(0, 7);
    const locked = await isPeriodLocked(user.societyId, period);
    if (locked) {
      return {
        success: false as const,
        error: "PERIOD_LOCKED",
        message: "This billing period is locked. Contact platform administrator.",
      };
    }

    const { generateSocietyBill } = await import("@/app/lib/billingService");
    const result = await generateSocietyBill({
      societyId: user.societyId!,
      societySlug,
      billingPeriod: period,
      amountPaise: Math.round(amount * 100),
      dueDate: new Date(dueDate),
      creatorId: user.userId,
      reason: reason.trim(),
      societyLevel: true,
    });

    return {
      success: true as const,
      billId: result.created[0]?._id ?? null,
      billNumber: result.created[0]?.billNumber ?? null,
      amount: formatINRFromPaise(result.totalAmountPaise),
      billingPeriod: result.billingPeriod,
      reason: reason.trim(),
    };
  },
  {
    name: "generate_society_bill",
    description:
      "Generate a society-level mutual expense bill (admin only). Creates one bill " +
      "for the whole society, not per member. Use for sinking fund, water charges, " +
      "electricity charges, repair fund, etc. Requires amount, dueDate, reason, " +
      "and optional billingPeriod (YYYY-MM).",
    schema: z.object({
      amount: z.number().describe("Bill amount in rupees (e.g. 8000)"),
      dueDate: z.string().describe("Due date in YYYY-MM-DD format"),
      reason: z.string().describe("Reason for the bill (e.g. Sinking fund)"),
      billingPeriod: z
        .string()
        .optional()
        .describe("Billing period in YYYY-MM format (defaults to current month)"),
    }),
  }
);
