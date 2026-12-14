import mongoose from "mongoose";

export const CHEQUE_STATUSES = ["expected", "received", "deposited", "clearing_pending", "cleared", "bounced", "cancelled"] as const;

const ChequeRecordSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    billId: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", default: null },
    flatId: { type: mongoose.Schema.Types.ObjectId, ref: "Flat", default: null },
    chequeNumber: { type: String, required: true, trim: true, maxlength: 40 },
    bank: { type: String, required: true, trim: true, maxlength: 120 },
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    chequeDate: { type: Date, required: true },
    receivedDate: { type: Date, default: null },
    depositDate: { type: Date, default: null },
    depositReference: { type: String, trim: true, maxlength: 120, default: "" },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: CHEQUE_STATUSES, default: "expected" },
    bounceReason: { type: String, trim: true, maxlength: 500, default: "" },
    bouncedAt: { type: Date, default: null },
    bounceChargePaise: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", default: null },
    remarks: { type: String, trim: true, maxlength: 1000, default: "" },
  },
  { timestamps: true }
);

ChequeRecordSchema.index({ societyId: 1, status: 1, createdAt: -1 });
ChequeRecordSchema.index({ societyId: 1, chequeNumber: 1, bank: 1 }, { unique: true });

const ChequeRecord = mongoose.models.ChequeRecord || mongoose.model("ChequeRecord", ChequeRecordSchema);
export default ChequeRecord;
