import mongoose from "mongoose";

export const PAYMENT_REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type PaymentRequestStatus = (typeof PAYMENT_REQUEST_STATUSES)[number];

const PaymentRequestSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    maintenanceId: { type: mongoose.Schema.Types.ObjectId, ref: "Maintenance", required: true },
    billId: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", default: null },
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    paymentMethod: {
      type: String,
      enum: ["upi", "bank_transfer", "cash", "cheque", "other"],
      required: true,
    },
    reference: { type: String, trim: true, maxlength: 160, default: "" },
    chequeNumber: { type: String, trim: true, maxlength: 40, default: "" },
    bank: { type: String, trim: true, maxlength: 120, default: "" },
    chequeDate: { type: Date, default: null },
    notes: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, enum: PAYMENT_REQUEST_STATUSES, default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", default: null },
    idempotencyKey: { type: String, trim: true, maxlength: 180, default: "" },
  },
  { timestamps: true }
);

PaymentRequestSchema.index({ societyId: 1, status: 1, createdAt: -1 });
PaymentRequestSchema.index({ userId: 1, createdAt: -1 });
PaymentRequestSchema.index({ maintenanceId: 1, status: 1 });
PaymentRequestSchema.index(
  { societyId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string", $gt: "" } } }
);

const PaymentRequest = mongoose.models.PaymentRequest || mongoose.model("PaymentRequest", PaymentRequestSchema);
export default PaymentRequest;
