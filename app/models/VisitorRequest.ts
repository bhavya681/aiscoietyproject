import mongoose from "mongoose";

export const VISITOR_STATUSES = [
  "requested",
  "awaiting_resident",
  "approved",
  "rejected",
  "entry_completed",
  "exit_completed",
  "expired",
  "cancelled",
] as const;
export type VisitorStatus = (typeof VISITOR_STATUSES)[number];

const VisitorRequestSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    flatId: { type: mongoose.Schema.Types.ObjectId, ref: "Flat", required: true },
    residentUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    watchmanId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    visitorName: { type: String, required: true, trim: true, maxlength: 120 },
    visitorPhone: { type: String, trim: true, maxlength: 30, default: "" },
    deliveryCompany: { type: String, trim: true, maxlength: 120, default: "" },
    deliveryCategory: { type: String, trim: true, maxlength: 80, default: "visitor" },
    purpose: { type: String, trim: true, maxlength: 300, default: "" },
    vehicleNumber: { type: String, trim: true, maxlength: 30, default: "" },
    photoUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    requestedAt: { type: Date, default: Date.now, required: true },
    residentRespondedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    actualEntryAt: { type: Date, default: null },
    exitAt: { type: Date, default: null },
    emergencyReason: { type: String, trim: true, maxlength: 500, default: "" },
    status: { type: String, enum: VISITOR_STATUSES, default: "awaiting_resident" },
  },
  { timestamps: true }
);

VisitorRequestSchema.index({ societyId: 1, status: 1, requestedAt: -1 });
VisitorRequestSchema.index({ societyId: 1, residentUserId: 1, requestedAt: -1 });
VisitorRequestSchema.index({ societyId: 1, flatId: 1, status: 1 });

const VisitorRequest = mongoose.models.VisitorRequest || mongoose.model("VisitorRequest", VisitorRequestSchema);
export default VisitorRequest;
