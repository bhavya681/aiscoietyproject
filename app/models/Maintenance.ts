import mongoose from "mongoose";

const MaintenanceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // Owning society. Older rows created before multi-society support may not
    // have one; every new row is stamped with the active society.
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      default: null,
    },

    // Optional hierarchy references keep legacy maintenance records valid.
    flatId: { type: mongoose.Schema.Types.ObjectId, ref: "Flat", default: null },
    associationId: { type: mongoose.Schema.Types.ObjectId, ref: "FlatMemberAssociation", default: null },
    billingPeriod: { type: String, trim: true, default: "" },
    rateConfigurationId: { type: mongoose.Schema.Types.ObjectId, ref: "MaintenanceConfiguration", default: null },
    rateSnapshotPaise: { type: Number, min: 0, default: null },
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
    pricingCalculatedAt: { type: Date, default: null },
    pricingSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },

    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bill",
      default: null,
    },

    monthlyAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    pendingAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "paid", "overdue"],
      default: "pending",
    },
    // Set when the resident (or an admin) settles the due amount.
    paidAt: {
      type: Date,
    },
    paymentMethod: {
      type: String,
      enum: ["upi", "bank_transfer", "cash", "cheque", "other"],
    },
  },
  {
    timestamps: true,
  }
);

// Every user-facing query filters by owner, society and due date.
MaintenanceSchema.index({ userId: 1, dueDate: -1 });
MaintenanceSchema.index({ societyId: 1, dueDate: -1 });
MaintenanceSchema.index({ billId: 1 });
MaintenanceSchema.index({ societyId: 1, status: 1, dueDate: 1 });
MaintenanceSchema.index(
  { societyId: 1, flatId: 1, billingPeriod: 1 },
  { unique: true, partialFilterExpression: { flatId: { $type: "objectId" }, billingPeriod: { $type: "string", $gt: "" } } }
);

const Maintenance =
  mongoose.models.Maintenance ||
  mongoose.model("Maintenance", MaintenanceSchema);

export default Maintenance;
