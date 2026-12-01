import mongoose from "mongoose";

const RateLimitBucketSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    count: {
      type: Number,
      required: true,
      min: 0,
    },
    resetAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

RateLimitBucketSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

const RateLimitBucket =
  mongoose.models.RateLimitBucket ||
  mongoose.model("RateLimitBucket", RateLimitBucketSchema);

export default RateLimitBucket;
