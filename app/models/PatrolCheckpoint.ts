import mongoose from "mongoose";

const PatrolCheckpointSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    area: { type: String, trim: true, maxlength: 160, default: "" },
    tokenHash: { type: String, required: true, unique: true },
    latitude: { type: Number, min: -90, max: 90, default: null },
    longitude: { type: Number, min: -180, max: 180, default: null },
    allowedRadiusMetres: { type: Number, min: 0, default: null },
    expectedFrequencyMinutes: { type: Number, min: 1, max: 1440, default: 120 },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

PatrolCheckpointSchema.index({ societyId: 1, active: 1 });

const PatrolCheckpoint = mongoose.models.PatrolCheckpoint || mongoose.model("PatrolCheckpoint", PatrolCheckpointSchema);
export default PatrolCheckpoint;
