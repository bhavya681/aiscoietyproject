import mongoose from "mongoose";

const PenaltyChargeSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    billId: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    configVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    status: { type: String, enum: ["active", "superseded", "waived", "adjusted"], default: "active" },
    asOfDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    chargeDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    principalAtCalculationPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    amountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    originalAmountPaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    waivedAmountPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    calculationReference: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, default: "", trim: true },
    reason: { type: String, default: "", trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requestId: { type: String, default: "", trim: true },
    waivedAt: { type: Date, default: null },
    waivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    waiverReason: { type: String, default: "", trim: true },
    adjustedAt: { type: Date, default: null },
    adjustedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    adjustmentReason: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

PenaltyChargeSchema.index({ societyId: 1, calculationReference: 1 }, { unique: true });
PenaltyChargeSchema.index(
  { societyId: 1, billId: 1 },
  { unique: true, name: "one_active_penalty_per_bill", partialFilterExpression: { status: "active" } }
);
PenaltyChargeSchema.index({ societyId: 1, billId: 1, status: 1, createdAt: -1 });
PenaltyChargeSchema.index({ societyId: 1, createdAt: -1 });

const PenaltyCharge =
  mongoose.models.PenaltyCharge || mongoose.model("PenaltyCharge", PenaltyChargeSchema);

export default PenaltyCharge;
