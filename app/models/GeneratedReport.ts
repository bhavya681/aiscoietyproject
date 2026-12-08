import mongoose from "mongoose";

const GeneratedReportSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    reportType: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    filename: { type: String, required: true, trim: true },
    mimeType: { type: String, default: "application/pdf" },
    params: { type: mongoose.Schema.Types.Mixed, default: {} },
    periodLabel: { type: String, default: "" },
    rowCount: { type: Number, default: 0 },
    summary: {
      type: [
        {
          label: { type: String, default: "" },
          value: { type: String, default: "" },
        },
      ],
      default: [],
    },
    notes: { type: String, default: "" },
    status: { type: String, enum: ["generated", "failed"], default: "generated" },
  },
  { timestamps: true }
);

GeneratedReportSchema.index({ societyId: 1, createdBy: 1, createdAt: -1 });

const GeneratedReport =
  mongoose.models.GeneratedReport ||
  mongoose.model("GeneratedReport", GeneratedReportSchema);

export default GeneratedReport;
