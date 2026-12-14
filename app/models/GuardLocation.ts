import mongoose from "mongoose";

const GuardLocationSchema = new mongoose.Schema(
  {
    watchmanId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    dutyId: { type: mongoose.Schema.Types.ObjectId, ref: "GuardDuty", required: true },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, min: 0, default: null },
    altitude: { type: Number, default: null },
    speed: { type: Number, min: 0, default: null },
    heading: { type: Number, min: 0, max: 360, default: null },
    recordedAt: { type: Date, required: true },
    receivedAt: { type: Date, default: Date.now, required: true },
    source: { type: String, enum: ["mobile", "web"], default: "mobile" },
    idempotencyKey: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

GuardLocationSchema.index({ dutyId: 1, recordedAt: -1 });
GuardLocationSchema.index({ societyId: 1, watchmanId: 1, recordedAt: -1 });
GuardLocationSchema.index({ dutyId: 1, idempotencyKey: 1 }, { unique: true });

const GuardLocation = mongoose.models.GuardLocation || mongoose.model("GuardLocation", GuardLocationSchema);
export default GuardLocation;
