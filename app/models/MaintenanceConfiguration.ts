import mongoose from "mongoose";

export const MAINTENANCE_SCOPES = ["society", "building", "wing", "flat"] as const;
export type MaintenanceScope = (typeof MAINTENANCE_SCOPES)[number];

const MaintenanceConfigurationSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    scope: { type: String, enum: MAINTENANCE_SCOPES, required: true },
    scopeId: { type: mongoose.Schema.Types.ObjectId, default: null },
    bhkType: { type: String, required: true, trim: true, maxlength: 30 },
    calculationType: { type: String, enum: ["fixed", "per_sqft"], default: "fixed" },
    areaBasis: { type: String, enum: ["carpet", "builtup"], default: "carpet" },
    parkingChargePerSlotPaise: { type: Number, min: 0, validate: Number.isSafeInteger, default: 0 },
    rentalSurchargePercent: { type: Number, min: 0, max: 100, default: 0 },
    amountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    configuredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

MaintenanceConfigurationSchema.index({ societyId: 1, scope: 1, scopeId: 1, bhkType: 1, effectiveFrom: -1 });

const MaintenanceConfiguration = mongoose.models.MaintenanceConfiguration || mongoose.model("MaintenanceConfiguration", MaintenanceConfigurationSchema);
export default MaintenanceConfiguration;
