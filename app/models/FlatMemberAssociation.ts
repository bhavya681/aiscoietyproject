import mongoose from "mongoose";

export const ASSOCIATION_RELATIONSHIPS = ["owner", "tenant", "family_member", "authorized_occupant"] as const;
export const ASSOCIATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type AssociationRelationship = (typeof ASSOCIATION_RELATIONSHIPS)[number];
export type AssociationStatus = (typeof ASSOCIATION_STATUSES)[number];

const FlatMemberAssociationSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    flatId: { type: mongoose.Schema.Types.ObjectId, ref: "Flat", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    relationship: { type: String, enum: ASSOCIATION_RELATIONSHIPS, required: true },
    status: { type: String, enum: ASSOCIATION_STATUSES, default: "pending" },
    isPrimary: { type: Boolean, default: false },
    remarks: { type: String, trim: true, default: "", maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    requestedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

FlatMemberAssociationSchema.index({ societyId: 1, flatId: 1, userId: 1, status: 1 });
FlatMemberAssociationSchema.index({ societyId: 1, userId: 1, status: 1 });
FlatMemberAssociationSchema.index(
  { societyId: 1, flatId: 1, isPrimary: 1 },
  { unique: true, partialFilterExpression: { status: "approved", isPrimary: true } }
);

const FlatMemberAssociation = mongoose.models.FlatMemberAssociation || mongoose.model("FlatMemberAssociation", FlatMemberAssociationSchema);
export default FlatMemberAssociation;
