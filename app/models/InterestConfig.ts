import mongoose from "mongoose";

import {
  DAY_COUNT_CONVENTIONS,
  ROUNDING_POLICIES,
} from "../lib/interestMath";

const InterestConfigSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    effectiveFrom: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    effectiveTo: {
      type: String,
      default: null,
      trim: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    annualRateBasisPoints: {
      type: Number,
      required: true,
      min: 0,
      max: 10_000,
      validate: Number.isSafeInteger,
    },
    gracePeriodDays: {
      type: Number,
      required: true,
      min: 0,
      max: 3_650,
      validate: Number.isSafeInteger,
    },
    dayCountConvention: {
      type: String,
      required: true,
      enum: DAY_COUNT_CONVENTIONS,
    },
    roundingPolicy: {
      type: String,
      required: true,
      enum: ROUNDING_POLICIES,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

InterestConfigSchema.index({ societyId: 1, version: 1 }, { unique: true });
InterestConfigSchema.index(
  { societyId: 1, effectiveFrom: 1 },
  { unique: true }
);
InterestConfigSchema.index({ societyId: 1, effectiveFrom: 1, effectiveTo: 1 });

const InterestConfig =
  mongoose.models.InterestConfig ||
  mongoose.model("InterestConfig", InterestConfigSchema);

export default InterestConfig;
