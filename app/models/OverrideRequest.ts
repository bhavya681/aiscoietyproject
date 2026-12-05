import mongoose from "mongoose";

export type OverrideRequestStatus = "pending" | "approved" | "rejected" | "expired" | "used";

export type OverrideOperation = "bill_generation" | "bill_modification" | "payment_recording" | "payment_reversal" | "interest_calculation" | "interest_waiver" | "penalty_application" | "penalty_waiver" | "balance_restoration" | "financial_correction";

const OverrideRequestSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
    },
    financialPeriodId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FinancialPeriod",
      required: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    requestedOperation: {
      type: String,
      enum: [
        "bill_generation",
        "bill_modification",
        "payment_recording",
        "payment_reversal",
        "interest_calculation",
        "interest_waiver",
        "penalty_application",
        "penalty_waiver",
        "balance_restoration",
        "financial_correction",
      ],
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
    },
    affectedRecords: [{
      type: String,
      trim: true,
    }],
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "expired", "used"],
      default: "pending",
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewReason: {
      type: String,
      default: "",
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    useCount: {
      type: Number,
      default: 0,
    },
    maxUses: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
  }
);

OverrideRequestSchema.index({ societyId: 1, status: 1 });
OverrideRequestSchema.index({ financialPeriodId: 1, status: 1 });
OverrideRequestSchema.index({ requestedBy: 1, createdAt: -1 });
OverrideRequestSchema.index({ reviewedBy: 1, reviewedAt: -1 });
OverrideRequestSchema.index({ expiresAt: 1, status: 1 });

const OverrideRequest =
  mongoose.models.OverrideRequest || mongoose.model("OverrideRequest", OverrideRequestSchema);

export default OverrideRequest;