import mongoose from "mongoose";

import type {
  ParkingChargeBand,
  PricingPlanConfig,
  PricingRule,
  RentalSurchargeConfig,
} from "@/app/lib/maintenancePricing";

const PricingRuleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    priority: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    enabled: { type: Boolean, default: true },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    conditions: { type: mongoose.Schema.Types.Mixed, required: true, default: {} },
    amountMode: {
      type: String,
      enum: ["fixed", "per_sqft"],
      required: true,
    },
    baseAmountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    perSqftRatePaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    additionalChargePaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const ParkingChargeBandSchema = new mongoose.Schema(
  {
    minSlots: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    maxSlots: { type: Number, default: null, min: 0 },
    chargePerSlotPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    fixedChargePaise: { type: Number, default: null, min: 0, validate: Number.isSafeInteger },
    parkingTypes: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: true }
);

const RentalSurchargeSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    mode: { type: String, enum: ["percentage", "fixed"], default: "percentage" },
    percent: { type: Number, default: 0, min: 0, max: 100 },
    fixedPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    basis: {
      type: String,
      enum: [
        "base",
        "area",
        "parking",
        "other",
        "base_and_area",
        "base_and_parking",
        "base_and_other",
        "total",
      ],
      default: "base",
    },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
  },
  { _id: false }
);

const MaintenancePricingPlanVersionSchema = new mongoose.Schema(
  {
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MaintenancePricingPlan",
      required: true,
      index: true,
    },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    status: {
      type: String,
      enum: ["draft", "active", "superseded", "inactive"],
      default: "draft",
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    rules: { type: [PricingRuleSchema], default: [] },
    parkingCharges: { type: [ParkingChargeBandSchema], default: [] },
    rentalSurcharge: { type: RentalSurchargeSchema, required: true },
    defaultRuleId: { type: String, default: null },
    currency: { type: String, enum: ["INR"], default: "INR" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    activatedAt: { type: Date, default: null },
    activatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

MaintenancePricingPlanVersionSchema.index({ planId: 1, version: 1 }, { unique: true });
MaintenancePricingPlanVersionSchema.index({ planId: 1, status: 1, effectiveFrom: -1 });

const MaintenancePricingPlanVersion =
  mongoose.models.MaintenancePricingPlanVersion ||
  mongoose.model("MaintenancePricingPlanVersion", MaintenancePricingPlanVersionSchema);

export default MaintenancePricingPlanVersion;

export function toPlanConfig(
  version: {
    _id: unknown;
    planId: unknown;
    version: number;
    name: string;
    description?: string;
    status: string;
    effectiveFrom: Date | string;
    effectiveTo: Date | string | null;
    rules: PricingRule[];
    parkingCharges: ParkingChargeBand[];
    rentalSurcharge: RentalSurchargeConfig;
    defaultRuleId: string | null;
    currency: string;
  } | null
): PricingPlanConfig | null {
  if (!version) return null;
  return {
    _id: String(version._id),
    planId: String(version.planId),
    name: version.name,
    description: version.description ?? "",
    version: version.version,
    status: version.status,
    effectiveFrom: new Date(version.effectiveFrom).toISOString(),
    effectiveTo: version.effectiveTo ? new Date(version.effectiveTo).toISOString() : null,
    rules: (version.rules ?? []).map((rule) => ({
      ...rule,
      _id: String(rule._id),
      effectiveFrom: new Date(rule.effectiveFrom).toISOString(),
      effectiveTo: rule.effectiveTo ? new Date(rule.effectiveTo).toISOString() : null,
      conditions: rule.conditions ?? {},
    })),
    parkingCharges: (version.parkingCharges ?? []).map((band) => ({
      ...band,
      _id: band._id ? String(band._id) : undefined,
      parkingTypes: band.parkingTypes ?? null,
    })),
    rentalSurcharge: {
      enabled: Boolean(version.rentalSurcharge?.enabled),
      mode: version.rentalSurcharge?.mode ?? "percentage",
      percent: Number(version.rentalSurcharge?.percent ?? 0),
      fixedPaise: Number(version.rentalSurcharge?.fixedPaise ?? 0),
      basis: version.rentalSurcharge?.basis ?? "base",
      effectiveFrom: new Date(
        version.rentalSurcharge?.effectiveFrom ?? version.effectiveFrom
      ).toISOString(),
      effectiveTo: version.rentalSurcharge?.effectiveTo
        ? new Date(version.rentalSurcharge.effectiveTo).toISOString()
        : null,
    },
    defaultRuleId: version.defaultRuleId ?? null,
    currency: "INR",
  };
}