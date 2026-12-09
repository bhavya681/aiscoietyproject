import mongoose from "mongoose";

const BuildingSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    details: { type: String, trim: true, default: "", maxlength: 500 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

BuildingSchema.index({ societyId: 1, name: 1 }, { unique: true });
BuildingSchema.index({ societyId: 1, active: 1 });

const Building = mongoose.models.Building || mongoose.model("Building", BuildingSchema);
export default Building;
