import mongoose from "mongoose";

const WingSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    details: { type: String, trim: true, default: "", maxlength: 500 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

WingSchema.index({ societyId: 1, buildingId: 1, name: 1 }, { unique: true });
WingSchema.index({ societyId: 1, buildingId: 1, active: 1 });

const Wing = mongoose.models.Wing || mongoose.model("Wing", WingSchema);
export default Wing;
