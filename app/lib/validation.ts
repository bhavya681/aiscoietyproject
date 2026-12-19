import { z } from "zod";

import { isValidBillingPeriod } from "@/app/lib/billingRules";
import {
  DAY_COUNT_CONVENTIONS,
  dayFromIso,
  parseBasisPoints,
  ROUNDING_POLICIES,
} from "@/app/lib/interestMath";
import { rupeesToPaise } from "@/app/lib/money";

export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid identifier.");

export const moneyInputSchema = z.union([z.number(), z.string()]).refine(
  (value) => {
    try {
      return rupeesToPaise(value) > 0;
    } catch {
      return false;
    }
  },
  "Amount must be a positive number with at most two decimal places."
);

export const billingPeriodSchema = z
  .string()
  .refine(isValidBillingPeriod, "Billing period must be YYYY-MM.");

export const paymentMethodSchema = z.enum([
  "upi",
  "bank_transfer",
  "cash",
  "cheque",
  "other",
]);

export const generateBillsSchema = z.object({
    billingPeriod: billingPeriodSchema,
    amount: moneyInputSchema.optional(),
    dueDate: z.string().min(1, "Due date is required."),
    reason: z.string().min(1, "Reason is required.").max(500),
    userIds: z.array(objectIdSchema).max(500).optional(),
    preview: z.boolean().default(false),
    memberIds: z.array(objectIdSchema).max(500).optional(), // alias for UI
    societyLevel: z.boolean().default(false),
    pricingPlanId: objectIdSchema.optional(),
    usePricing: z.boolean().optional(),
    pricingDate: z.string().optional(),
  });

export const payBillSchema = z.object({
  amount: moneyInputSchema.optional(),
  paymentMethod: paymentMethodSchema,
  confirmation: z.literal(true),
});

export const editBillSchema = z.object({
  amount: moneyInputSchema.optional(),
  dueDate: z.string().min(1, "Due date is required.").optional(),
  reason: z.string().min(1, "Reason is required.").max(500).optional(),
  status: z.enum(["draft", "issued", "partially_paid", "paid", "overdue", "cancelled"]).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const interestDateSchema = z.string().refine(
  (value) => {
    try {
      dayFromIso(value);

      return true;
    } catch {
      return false;
    }
  },
  "Date must be a valid UTC date in YYYY-MM-DD format."
);

const interestRateSchema = z.union([z.string(), z.number()]).refine(
  (value) => {
    try {
      parseBasisPoints(value);

      return true;
    } catch {
      return false;
    }
  },
  "Annual rate must be between 0 and 100 with at most two decimals."
);

export const interestConfigSchema = z.object({
  annualRatePercent: interestRateSchema,
  effectiveFrom: interestDateSchema,
  effectiveTo: interestDateSchema.nullable().optional(),
  gracePeriodDays: z.number().int().min(0).max(3650),
  dayCountConvention: z.enum(DAY_COUNT_CONVENTIONS),
  roundingPolicy: z.enum(ROUNDING_POLICIES),
  description: z.string().max(500).optional(),
  reason: z.string().min(3).max(500),
});

export const interestPreviewSchema = z.object({
  billId: objectIdSchema,
  asOfDate: interestDateSchema,
});

export const interestCalculateSchema = interestPreviewSchema.extend({
  recalculate: z.boolean().default(false),
  reason: z.string().max(500).optional(),
});

export const interestWaiverSchema = z.object({
  billId: objectIdSchema,
  amount: moneyInputSchema,
  reason: z.string().min(3).max(500),
  calculationId: objectIdSchema.optional(),
});

export const interestReversalSchema = z.object({
  allocationId: objectIdSchema,
  reason: z.string().min(3).max(500),
});

export const interestHistoryQuerySchema = paginationSchema.extend({
  billId: objectIdSchema.optional(),
});

export const penaltyConfigSchema = z.object({
  effectiveFrom: interestDateSchema,
  effectiveTo: interestDateSchema.nullable().optional(),
  mode: z.enum(["fixed", "percent"]),
  fixedAmount: moneyInputSchema.optional(),
  percent: z.union([z.number(), z.string()]).optional(),
  gracePeriodDays: z.number().int().min(0).max(3650),
  description: z.string().max(500).optional(),
  reason: z.string().min(3).max(500),
});

export const penaltyApplySchema = z.object({
  billId: objectIdSchema,
  asOfDate: interestDateSchema,
  reason: z.string().max(500).optional(),
});

export const penaltyWaiveSchema = z.object({
  billId: objectIdSchema,
  amountPaise: z.number().int().positive("Waiver amount must be a positive integer."),
  reason: z.string().min(3).max(500, "Reason must be between 3 and 500 characters."),
});

export const penaltyAdjustSchema = z.object({
  billId: objectIdSchema,
  newAmountPaise: z.number().int().nonnegative("Adjusted amount must be a non-negative integer."),
  reason: z.string().min(3).max(500, "Reason must be between 3 and 500 characters."),
});
