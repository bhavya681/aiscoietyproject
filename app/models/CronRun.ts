import mongoose from "mongoose";

const CronRunSchema = new mongoose.Schema(
  {
    jobName: { type: String, required: true, trim: true },
    slotKey: { type: String, required: true, trim: true }, // e.g. 2026-05 monthly-bill
    status: { type: String, enum: ["running", "completed", "failed"], default: "running" },
    startedAt: { type: Date, default: Date.now, required: true },
    completedAt: { type: Date, default: null },
    actorId: { type: String, default: "system", trim: true },
    summary: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

CronRunSchema.index({ jobName: 1, slotKey: 1 }, { unique: true });
CronRunSchema.index({ jobName: 1, startedAt: -1 });

const CronRun = mongoose.models.CronRun || mongoose.model("CronRun", CronRunSchema);
export default CronRun;
