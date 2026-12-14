import mongoose from "mongoose";

const WatchmanAssignmentSchema = new mongoose.Schema(
  {
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: "Society", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    employeeId: { type: String, trim: true, maxlength: 60, default: "" },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    shiftName: { type: String, trim: true, maxlength: 80, default: "" },
    shiftStart: { type: String, trim: true, maxlength: 5, default: "" },
    shiftEnd: { type: String, trim: true, maxlength: 5, default: "" },
    patrolArea: { type: String, trim: true, maxlength: 160, default: "" },
    active: { type: Boolean, default: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

WatchmanAssignmentSchema.index({ societyId: 1, userId: 1 }, { unique: true });
WatchmanAssignmentSchema.index({ societyId: 1, active: 1 });

const WatchmanAssignment =
  mongoose.models.WatchmanAssignment || mongoose.model("WatchmanAssignment", WatchmanAssignmentSchema);

export default WatchmanAssignment;
