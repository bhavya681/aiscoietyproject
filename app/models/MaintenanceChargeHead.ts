import mongoose from "mongoose";

export const CHARGE_CALCULATION_TYPES = ["per_sqft", "per_sqm", "fixed_flat", "bhk", "percentage", "custom"] as const;
export type ChargeCalculationType = (typeof CHARGE_CALCULATION_TYPES)[number];

const MaintenanceChargeHeadSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    calculationType: { type: String, enum: CHARGE_CALCULATION_TYPES, required: true },
    amountPaise: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    rateBasisPoints: { type: Number, min: 0, max: 10000, default: null },
    applicability: { type: mongoose.Schema.Types.Mixed, default: {} },
    effectiveFrom: { type: Date, required: true },
    billingFrequency: { type: String, enum: ["monthly", "quarterly", "half_yearly", "yearly"], default: "monthly" },
    approvalStatus: { type: String, enum: ["draft", "pending", "approved", "rejected"], default: "pending" },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

MaintenanceChargeHeadSchema.index({ societyId: 1, active: 1, name: 1 });
MaintenanceChargeHeadSchema.index({ societyId: 1, effectiveFrom: -1 });

const MaintenanceChargeHead = mongoose.models.MaintenanceChargeHead || mongoose.model("MaintenanceChargeHead", MaintenanceChargeHeadSchema);
export default MaintenanceChargeHead;
