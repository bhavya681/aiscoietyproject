import mongoose from "mongoose";

export const ROLE_APPLICATION_ROLES = [
  "resident",
  "chairman",
  "secretary",
  "treasurer",
  "accountant",
  "internal_auditor",
  "external_auditor",
  "watchman",
] as const;
export type RoleApplicationRole = (typeof ROLE_APPLICATION_ROLES)[number];

export const ROLE_APPLICATION_STATUSES = [
  "pending",
  "under_review",
  "approved",
  "rejected",
  "cancelled",
  "revoked",
] as const;
export type RoleApplicationStatus = (typeof ROLE_APPLICATION_STATUSES)[number];

const HistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ROLE_APPLICATION_STATUSES, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, default: "", maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const RoleApplicationSchema = new mongoose.Schema(
  {
    applicantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    membershipId: { type: mongoose.Schema.Types.ObjectId, ref: "Membership", default: null },
    requestedRole: { type: String, enum: ROLE_APPLICATION_ROLES, required: true },
    applicationType: { type: String, enum: ["resident", "role"], required: true },
    reason: { type: String, trim: true, default: "", maxlength: 2000 },
    contact: { type: String, trim: true, default: "", maxlength: 120 },
    flatId: { type: mongoose.Schema.Types.ObjectId, ref: "Flat", default: null },
    relationship: { type: String, trim: true, default: "" },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    supportingDocuments: [{ type: String, trim: true }],
    status: { type: String, enum: ROLE_APPLICATION_STATUSES, default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewReason: { type: String, trim: true, default: "", maxlength: 2000 },
    history: { type: [HistorySchema], default: [] },
  },
  { timestamps: true }
);

RoleApplicationSchema.index({ societyId: 1, status: 1, createdAt: -1 });
RoleApplicationSchema.index({ applicantId: 1, societyId: 1, status: 1 });
RoleApplicationSchema.index(
  { applicantId: 1, societyId: 1, requestedRole: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["pending", "under_review"] } } }
);

const RoleApplication = mongoose.models.RoleApplication || mongoose.model("RoleApplication", RoleApplicationSchema);
export default RoleApplication;
