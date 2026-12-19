import mongoose from "mongoose";

const MaintenancePricingPlanSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    status: {
      type: String,
      enum: ["draft", "active", "inactive"],
      default: "draft",
    },
    activeVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MaintenancePricingPlanVersion",
      default: null,
    },
    currentVersionNumber: { type: Number, default: 1, min: 1 },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    activatedAt: { type: Date, default: null },
    activatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

MaintenancePricingPlanSchema.index({ societyId: 1, status: 1, updatedAt: -1 });
MaintenancePricingPlanSchema.index({ societyId: 1, activeVersionId: 1 });

const MaintenancePricingPlan =
  mongoose.models.MaintenancePricingPlan ||
  mongoose.model("MaintenancePricingPlan", MaintenancePricingPlanSchema);

export default MaintenancePricingPlan;