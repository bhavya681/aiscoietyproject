import mongoose from "mongoose";

const StructureSetupOperationSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    source: { type: String, enum: ["quick_setup", "excel_import"], required: true },
    mode: { type: String, enum: ["all_or_nothing", "valid_only"], required: true },
    status: { type: String, enum: ["preview", "running", "completed", "failed"], default: "preview" },
    idempotencyKey: { type: String, required: true, trim: true },
    rows: { type: [mongoose.Schema.Types.Mixed], default: [] },
    validationErrors: { type: [mongoose.Schema.Types.Mixed], default: [] },
    summary: { type: mongoose.Schema.Types.Mixed, default: null },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

StructureSetupOperationSchema.index({ societyId: 1, createdAt: -1 });
StructureSetupOperationSchema.index({ societyId: 1, idempotencyKey: 1 }, { unique: true });

const StructureSetupOperation =
  mongoose.models.StructureSetupOperation ||
  mongoose.model("StructureSetupOperation", StructureSetupOperationSchema);

export default StructureSetupOperation;
