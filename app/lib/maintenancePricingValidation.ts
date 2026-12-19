import { z } from "zod";

import { objectIdSchema } from "@/app/lib/validation";

const dateStringSchema = z.string().min(1, "Date is required.");
const nullableDateStringSchema = z.string().min(1).nullable().optional().default(null);

export const parkingChargeBandSchema = z.object({
  minSlots: z.number().int().min(0, "Minimum slots must be 0 or greater."),
  maxSlots: z.number().int().min(0).nullable().optional().default(null),
  chargePerSlotPaise: z.number().int().min(0).optional().default(0),
  fixedChargePaise: z.number().int().min(0).nullable().optional().default(null),
  parkingTypes: z.array(z.string().min(1)).min(1).optional().nullable().default(null),
});

export const rentalSurchargeSchema = z.object({
  enabled: z.boolean().default(false),
  mode: z.enum(["percentage", "fixed"]).default("percentage"),
  percent: z.number().min(0).max(100).optional().default(0),
  fixedPaise: z.number().int().min(0).optional().default(0),
  basis: z
    .enum([
      "base",
      "area",
      "parking",
      "other",
      "base_and_area",
      "base_and_parking",
      "base_and_other",
      "total",
    ])
    .default("base"),
  effectiveFrom: dateStringSchema,
  effectiveTo: nullableDateStringSchema,
});

export const pricingRuleInputSchema = z.object({
  _id: z.string().optional(),
  name: z.string().trim().min(1, "Rule name is required.").max(160),
  description: z.string().trim().max(1000).optional().default(""),
  priority: z.number().int().min(0, "Priority must be 0 or greater."),
  enabled: z.boolean().optional().default(true),
  effectiveFrom: dateStringSchema,
  effectiveTo: nullableDateStringSchema,
  conditions: z.record(z.string(), z.unknown()),
  amountMode: z.enum(["fixed", "per_sqft"]),
  baseAmountPaise: z.number().int().min(0).optional(),
  perSqftRatePaise: z.number().int().min(0).optional(),
  additionalChargePaise: z.number().int().min(0).optional().default(0),
  isDefault: z.boolean().optional().default(false),
});

export const pricingVersionInputSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  effectiveFrom: dateStringSchema.optional(),
  effectiveTo: nullableDateStringSchema,
  rules: z.array(pricingRuleInputSchema).optional(),
  parkingCharges: z.array(parkingChargeBandSchema).optional(),
  rentalSurcharge: rentalSurchargeSchema.optional(),
  defaultRuleId: z.string().min(1).nullable().optional(),
});

export const pricingPlanCreateSchema = z.object({
  name: z.string().trim().min(1, "Plan name is required.").max(160),
  description: z.string().trim().max(1000).optional().default(""),
  effectiveFrom: dateStringSchema,
  effectiveTo: nullableDateStringSchema,
  version: pricingVersionInputSchema,
});

export const pricingPlanUpdateSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  effectiveFrom: dateStringSchema.optional(),
  effectiveTo: nullableDateStringSchema,
  version: pricingVersionInputSchema.optional(),
});

export const pricingPreviewSchema = z.object({
  versionId: objectIdSchema.optional(),
  includeFlats: z.boolean().optional().default(true),
  calculationDate: z.string().optional(),
});

export const pricingRuleUpdateSchema = pricingRuleInputSchema.extend({
  id: z.string().optional(),
});

export const pricingPlanIdSchema = objectIdSchema;