import mongoose from "mongoose";

const PatrolCheckpointLogSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    dutyId: { type: mongoose.Schema.Types.ObjectId, ref: "GuardDuty", required: true },
    watchmanId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    checkpointId: { type: mongoose.Schema.Types.ObjectId, ref: "PatrolCheckpoint", required: true },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, min: 0, default: null },
    distanceMetres: { type: Number, min: 0, default: null },
    scannedAt: { type: Date, default: Date.now, required: true },
    accepted: { type: Boolean, default: true },
    rejectionReason: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

PatrolCheckpointLogSchema.index({ dutyId: 1, checkpointId: 1 }, { unique: true });
PatrolCheckpointLogSchema.index({ societyId: 1, scannedAt: -1 });

const PatrolCheckpointLog = mongoose.models.PatrolCheckpointLog || mongoose.model("PatrolCheckpointLog", PatrolCheckpointLogSchema);
export default PatrolCheckpointLog;
