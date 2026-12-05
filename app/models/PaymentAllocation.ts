import mongoose from "mongoose";

const PaymentAllocationSchema = new mongoose.Schema(
  {
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bill",
      required: true,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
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
      required: true,
    },
    principalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    interestPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    penaltyPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    allocationDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    reversedAt: {
      type: Date,
      default: null,
    },
    reversalReason: {
      type: String,
      default: "",
      trim: true,
    },
    reversedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reversalReference: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

PaymentAllocationSchema.index(
  { paymentId: 1, billId: 1 },
  { unique: true }
);
PaymentAllocationSchema.index({ billId: 1, createdAt: -1 });
PaymentAllocationSchema.index({ societyId: 1, createdAt: -1 });
PaymentAllocationSchema.index({ societyId: 1, billId: 1, allocationDate: 1 });
PaymentAllocationSchema.index({ societyId: 1, reversedAt: 1 });

const PaymentAllocation =
  mongoose.models.PaymentAllocation ||
  mongoose.model("PaymentAllocation", PaymentAllocationSchema);

export default PaymentAllocation;
