import mongoose from "mongoose";

const FinancialPeriodSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
    },
    financialYear: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-\d{4}$/,
    },
    month: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },
    periodStart: {
      type: Date,
      required: true,
    },
    periodEnd: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["open", "locked"],
      default: "open",
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    lockReason: {
      type: String,
      default: "",
      trim: true,
    },
    overrideRequestedAt: {
      type: Date,
      default: null,
    },
    overrideRequestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    overrideReason: {
      type: String,
      default: "",
      trim: true,
    },
    overrideApprovedAt: {
      type: Date,
      default: null,
    },
    overrideApprovedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    overrideApprovalReason: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

FinancialPeriodSchema.index({ societyId: 1, financialYear: 1, month: 1 }, { unique: true });
FinancialPeriodSchema.index({ societyId: 1, status: 1, periodEnd: 1 });
FinancialPeriodSchema.index({ societyId: 1, periodEnd: 1 });

const FinancialPeriod =
  mongoose.models.FinancialPeriod || mongoose.model("FinancialPeriod", FinancialPeriodSchema);

export default FinancialPeriod;