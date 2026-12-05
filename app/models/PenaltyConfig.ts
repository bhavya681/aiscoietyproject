import mongoose from "mongoose";

const PenaltyConfigSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    effectiveFrom: { type: String, required: true, trim: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    effectiveTo: { type: String, default: null, trim: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    mode: { type: String, enum: ["fixed", "percent"], required: true },
    fixedAmountPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    percentBasisPoints: { type: Number, default: 0, min: 0, max: 100000, validate: Number.isSafeInteger },
    gracePeriodDays: { type: Number, required: true, min: 0, max: 3650, validate: Number.isSafeInteger },
    description: { type: String, default: "", trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

PenaltyConfigSchema.index({ societyId: 1, version: 1 }, { unique: true });
PenaltyConfigSchema.index({ societyId: 1, effectiveFrom: 1 }, { unique: true });
PenaltyConfigSchema.index({ societyId: 1, effectiveFrom: 1, effectiveTo: 1 });

const PenaltyConfig =
  mongoose.models.PenaltyConfig || mongoose.model("PenaltyConfig", PenaltyConfigSchema);

export default PenaltyConfig;
