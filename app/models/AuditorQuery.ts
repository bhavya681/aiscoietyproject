import mongoose from "mongoose";

export const AUDITOR_QUERY_STATUSES = ["open", "assigned", "in_progress", "response_submitted", "reopened", "resolved", "closed"] as const;

const AuditorQuerySchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    queryNumber: { type: String, required: true, unique: true, trim: true },
    relatedBillId: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", default: null },
    relatedFlatId: { type: mongoose.Schema.Types.ObjectId, ref: "Flat", default: null },
    chargeHeadId: { type: mongoose.Schema.Types.ObjectId, ref: "MaintenanceChargeHead", default: null },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    supportingDocumentUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    priority: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    response: { type: String, trim: true, maxlength: 3000, default: "" },
    resolution: { type: String, trim: true, maxlength: 3000, default: "" },
    status: { type: String, enum: AUDITOR_QUERY_STATUSES, default: "open" },
    raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    history: { type: [{ action: String, note: String, actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, at: { type: Date, default: Date.now } }], default: [] },
  },
  { timestamps: true }
);

AuditorQuerySchema.index({ societyId: 1, status: 1, createdAt: -1 });
AuditorQuerySchema.index({ societyId: 1, assignedTo: 1, status: 1 });

const AuditorQuery = mongoose.models.AuditorQuery || mongoose.model("AuditorQuery", AuditorQuerySchema);
export default AuditorQuery;
