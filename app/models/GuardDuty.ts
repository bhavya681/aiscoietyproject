import mongoose from "mongoose";

export const GUARD_DUTY_STATUSES = ["scheduled", "active", "completed", "cancelled", "interrupted"] as const;
export type GuardDutyStatus = (typeof GUARD_DUTY_STATUSES)[number];

const LocationSchema = new mongoose.Schema(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, min: 0, default: null },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const GuardDutySchema = new mongoose.Schema(
  {
    watchmanId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: "WatchmanAssignment", required: true },
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    shiftName: { type: String, trim: true, default: "" },
    startTime: { type: Date, default: null },
    endTime: { type: Date, default: null },
    startLocation: { type: LocationSchema, default: null },
    endLocation: { type: LocationSchema, default: null },
    status: { type: String, enum: GUARD_DUTY_STATUSES, default: "active" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    completedAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: true }
);

GuardDutySchema.index({ societyId: 1, watchmanId: 1, status: 1, startTime: -1 });
GuardDutySchema.index({ societyId: 1, status: 1, updatedAt: -1 });
GuardDutySchema.index(
  { watchmanId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "active" } }
);

const GuardDuty = mongoose.models.GuardDuty || mongoose.model("GuardDuty", GuardDutySchema);
export default GuardDuty;
