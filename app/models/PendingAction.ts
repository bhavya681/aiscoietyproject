import mongoose from "mongoose";

const PendingActionSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
    },
    type: {
      type: String,
      enum: [
        "pay_maintenance",
        "generate_society_bill",
        "generate_member_bills",
        "verify_platform_payment",
        "set_platform_admin",
        "set_financial_period_lock",
        "review_override_request",
      ],
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      default: null,
    },
    societyRole: {
      type: String,
      enum: ["owner", "admin", "chairman", "secretary", "treasurer", "accountant", "internal_auditor", "external_auditor", "watchman", "resident"],
      default: "resident",
    },
    maintenanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Maintenance",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    paymentMethod: {
      type: String,
      enum: ["upi", "bank_transfer", "cash", "cheque", "other"],
      required: true,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "consumed",
        "cancelled",
        "expired",
        "superseded",
      ],
      default: "pending",
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    consumedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

PendingActionSchema.index({ userId: 1, status: 1, createdAt: -1 });
PendingActionSchema.index({ societyId: 1, status: 1 });
PendingActionSchema.index({ expiresAt: 1 });

const PendingAction =
  mongoose.models.PendingAction ||
  mongoose.model("PendingAction", PendingActionSchema);

export default PendingAction;
