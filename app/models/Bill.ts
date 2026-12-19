import mongoose from "mongoose";

const BillSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    membershipId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Membership",
      default: null,
    },
    flatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Flat",
      default: null,
    },
    associationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FlatMemberAssociation",
      default: null,
    },
    flat: {
      type: String,
      default: "",
      trim: true,
    },
    billNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    billingPeriod: {
      type: String,
      required: true,
      trim: true,
    },
    financialYear: {
      type: String,
      required: true,
      trim: true,
    },
    issueDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    principalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    paidPrincipalPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    outstandingPrincipalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    interestPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    paidInterestPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    waivedInterestPaise: {
      type: Number,
      required: true,
      default: 0,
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
    paidPenaltyPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    waivedPenaltyPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    totalPayablePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    outstandingPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    status: {
      type: String,
      enum: [
        "draft",
        "issued",
        "partially_paid",
        "paid",
        "overdue",
        "cancelled",
      ],
      default: "issued",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partial", "paid"],
      default: "unpaid",
    },
    cancelledAt: {
      type: Date,
    },
    cancellationReason: {
      type: String,
      default: "",
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    source: {
      type: String,
      enum: ["individual", "bulk"],
      default: "bulk",
    },
    reason: {
      type: String,
      required: true,
      default: "",
      trim: true,
      maxlength: 500,
    },
    pricingPlanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MaintenancePricingPlan",
      default: null,
    },
    pricingVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MaintenancePricingPlanVersion",
      default: null,
    },
    pricingVersion: { type: Number, default: null, min: 1 },
    pricingStatus: {
      type: String,
      enum: ["matched", "default", "multiple", "no_match"],
      default: null,
    },
    pricingCalculatedAt: { type: Date, default: null },
    pricingMatchedRuleIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    pricingSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

BillSchema.index({ societyId: 1, status: 1, dueDate: 1 });
BillSchema.index({ societyId: 1, billingPeriod: 1 });
BillSchema.index({ societyId: 1, outstandingPaise: 1 });
BillSchema.index(
  { societyId: 1, flatId: 1, billingPeriod: 1 },
  { unique: true, partialFilterExpression: { flatId: { $type: "objectId" }, billingPeriod: { $type: "string", $gt: "" } } }
);


const Bill =
  mongoose.models.Bill || mongoose.model("Bill", BillSchema);

export default Bill;
