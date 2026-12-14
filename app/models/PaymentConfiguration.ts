import mongoose from "mongoose";

const PaymentConfigurationSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    societyName: { type: String, required: true, trim: true, maxlength: 160 },
    upiId: { type: String, required: true, trim: true, maxlength: 120 },
    accountHolderName: { type: String, required: true, trim: true, maxlength: 160 },
    bankDetails: { type: mongoose.Schema.Types.Mixed, default: {} },
    paymentInstructions: { type: String, trim: true, maxlength: 2000, default: "" },
    logoUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    qrPayload: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, enum: ["pending", "under_review", "approved", "rejected", "suspended"], default: "pending" },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewReason: { type: String, trim: true, maxlength: 1000, default: "" },
    revision: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true }
);

PaymentConfigurationSchema.index({ societyId: 1, createdAt: -1 });
PaymentConfigurationSchema.index({ societyId: 1, status: 1 });

const PaymentConfiguration = mongoose.models.PaymentConfiguration || mongoose.model("PaymentConfiguration", PaymentConfigurationSchema);
export default PaymentConfiguration;
