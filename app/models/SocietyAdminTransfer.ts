import mongoose from "mongoose";

const SocietyAdminTransferSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    toUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["completed", "failed"], required: true },
    reason: { type: String, trim: true, default: "" },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SocietyAdminTransferSchema.index({ societyId: 1, createdAt: -1 });

const SocietyAdminTransfer = mongoose.models.SocietyAdminTransfer || mongoose.model("SocietyAdminTransfer", SocietyAdminTransferSchema);
export default SocietyAdminTransfer;
