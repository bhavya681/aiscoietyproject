import mongoose from "mongoose";

const InterestCalculationSchema = new mongoose.Schema(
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
    calculationReference: {
      type: String,
      required: true,
      trim: true,
    },
    idempotencyKey: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["active", "superseded"],
      default: "active",
    },
    periodStart: {
      type: String,
      default: null,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    periodEnd: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    asOfDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    openingPrincipalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    principalReductionPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    closingPrincipalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    annualRateBasisPoints: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    dayCountConvention: {
      type: String,
      required: true,
    },
    roundingPolicy: {
      type: String,
      required: true,
    },
    configVersions: {
      type: [Number],
      default: [],
    },
    configSnapshots: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    principalReductions: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    segments: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    days: {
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
    formulaVersion: {
      type: String,
      required: true,
    },
    supersedesId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InterestCalculation",
      default: null,
    },
    supersededById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InterestCalculation",
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
    },
    requestId: {
      type: String,
      default: "",
      trim: true,
    },
    calculationTimestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

InterestCalculationSchema.index(
  { societyId: 1, calculationReference: 1 },
  { unique: true }
);
InterestCalculationSchema.index(
  { societyId: 1, billId: 1 },
  {
    unique: true,
    name: "one_active_interest_calculation_per_bill",
    partialFilterExpression: { status: "active" },
  }
);
InterestCalculationSchema.index({ societyId: 1, billId: 1, status: 1 });
InterestCalculationSchema.index({ societyId: 1, billId: 1, asOfDate: -1 });
InterestCalculationSchema.index({ societyId: 1, calculationTimestamp: -1 });

const InterestCalculation =
  mongoose.models.InterestCalculation ||
  mongoose.model("InterestCalculation", InterestCalculationSchema);

export default InterestCalculation;
