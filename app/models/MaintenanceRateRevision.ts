import mongoose from "mongoose";

const MaintenanceRateRevisionSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    chargeHeadId: { type: mongoose.Schema.Types.ObjectId, ref: "MaintenanceChargeHead", required: true },
    previousAmountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    newAmountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    effectiveDate: { type: Date, required: true },
    proposedDate: { type: Date, default: Date.now },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    governmentReference: { type: String, trim: true, maxlength: 200, default: "" },
    supportingDocumentUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    meetingResolution: { type: String, trim: true, maxlength: 1000, default: "" },
    applicableFlats: [{ type: mongoose.Schema.Types.ObjectId, ref: "Flat" }],
    remarks: { type: String, trim: true, maxlength: 1000, default: "" },
    footnotes: { type: String, trim: true, maxlength: 2000, default: "" },
    status: { type: String, enum: ["proposed", "approved", "rejected"], default: "proposed" },
    proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvalDate: { type: Date, default: null },
  },
  { timestamps: true }
);

MaintenanceRateRevisionSchema.index({ societyId: 1, status: 1, effectiveDate: -1 });
MaintenanceRateRevisionSchema.index({ societyId: 1, chargeHeadId: 1, effectiveDate: -1 });

const MaintenanceRateRevision = mongoose.models.MaintenanceRateRevision || mongoose.model("MaintenanceRateRevision", MaintenanceRateRevisionSchema);
export default MaintenanceRateRevision;
