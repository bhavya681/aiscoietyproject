import mongoose from "mongoose";

const AuditLogSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.Mixed,
      ref: "Society",
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
    },
    before: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    after: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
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
  },
  {
    timestamps: true,
  }
);

AuditLogSchema.index({ societyId: 1, createdAt: -1 });
AuditLogSchema.index({ societyId: 1, action: 1, createdAt: -1 });
AuditLogSchema.index({ entityType: 1, entityId: 1 });

const AuditLog =
  mongoose.models.AuditLog ||
  mongoose.model("AuditLog", AuditLogSchema);

export default AuditLog;
