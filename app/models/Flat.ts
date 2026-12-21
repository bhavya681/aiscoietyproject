import mongoose from "mongoose";

export const FLAT_STATUSES = ["vacant", "occupied", "pending_approval"] as const;
export type FlatStatus = (typeof FLAT_STATUSES)[number];

const FlatSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", required: true },
    wingId: { type: mongoose.Schema.Types.ObjectId, ref: "Wing", required: true },
    number: { type: String, required: true, trim: true, maxlength: 40 },
    bhkType: { type: String, required: true, trim: true, maxlength: 30 },
    carpetArea: { type: Number, min: 0, default: null },
    builtupArea: { type: Number, min: 0, default: null },
    occupancyStatus: {
      type: String,
      enum: ["owner_occupied", "rented", "vacant", "unknown"],
      default: "unknown",
    },
    parkingAvailable: { type: Boolean, default: false },
    parkingSlots: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    parkingType: {
      type: String,
      enum: ["open", "covered", "stilt", "basement", "secured", "other"],
      default: null,
    },
    parkingNumber: { type: String, trim: true, maxlength: 80, default: null },
    occupancyUpdatedAt: { type: Date, default: null },
    occupancyUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    status: { type: String, enum: FLAT_STATUSES, default: "vacant" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

FlatSchema.index({ societyId: 1, wingId: 1, number: 1 }, { unique: true });
FlatSchema.index({ societyId: 1, buildingId: 1, wingId: 1 });
FlatSchema.index({ societyId: 1, status: 1 });

const Flat = mongoose.models.Flat || mongoose.model("Flat", FlatSchema);
export default Flat;
