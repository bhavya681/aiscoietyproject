import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
    },

    phone: {
      type: String,
      required: true,
      trim: true,
    },

    address: {
      type: String,
      required: true,
      trim: true,
    },

    role: {
      type: String,
      enum: ["admin", "resident"],
      default: "resident",
    },

    /**
     * Website-wide (platform) administrator flag.
     * Distinct from per-society admin/owner role in Membership.
     */
    platformAdmin: {
      type: Boolean,
      default: false,
    },

    /**
     * The society the account is currently working in.
     *
     * A resident can belong to several societies, so the UI and the API need a
     * single "active" one. This is only a pointer; authorization is always
     * checked against the matching Membership row, never against this field.
     */
    activeSocietyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      default: null,
    },

    // Incremented by security-sensitive workflows for future session
    // invalidation and retained for backwards-compatible accounts.
    sessionVersion: {
      type: Number,
      default: 0,
      min: 0,
    },

    activeFlatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Flat",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.models.User || mongoose.model("User", UserSchema);

UserSchema.index({ platformAdmin: 1 });

export default User;
