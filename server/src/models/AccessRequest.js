import mongoose from "mongoose";

const accessRequestSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        module: {
            type: String,
            required: true,
            index: true,
        },
        status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "pending",
        },
        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        reviewComment: {
            type: String,
        },
        reviewedAt: {
            type: Date,
        },
    },
    { timestamps: true }
);

export const AccessRequest = mongoose.model("AccessRequest", accessRequestSchema);
