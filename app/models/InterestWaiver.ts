import mongoose from "mongoose";

const InterestWaiverSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
    },
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bill",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    calculationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InterestCalculation",
      default: null,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    waiverReference: {
      type: String,
      required: true,
      trim: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    requestId: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

InterestWaiverSchema.index(
  { societyId: 1, waiverReference: 1 },
  { unique: true }
);
InterestWaiverSchema.index({ societyId: 1, billId: 1, createdAt: -1 });
InterestWaiverSchema.index({ societyId: 1, createdAt: -1 });

const InterestWaiver =
  mongoose.models.InterestWaiver ||
  mongoose.model("InterestWaiver", InterestWaiverSchema);

export default InterestWaiver;
