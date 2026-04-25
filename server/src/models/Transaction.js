import mongoose from "mongoose";

const { Schema, model } = mongoose;

const TransactionSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        plan: { type: Schema.Types.ObjectId, ref: "Plan", required: true },
        coupon: { type: Schema.Types.ObjectId, ref: "Coupon", default: null },
        amountPaid: { type: Number, required: true },
        razorpayOrderId: { type: String, required: true, index: true },
        razorpayPaymentId: { type: String },
        razorpaySignature: { type: String },
        status: { type: String, enum: ["PENDING", "SUCCESS", "FAILED", "REFUNDED", "REFUND_REQUESTED"], default: "PENDING" },

        // User refund reason
        userRefundReason: { type: String, default: null },

        // Admin audit fields
        adminNote: { type: String, default: null },
        adminActionBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
        adminActionAt: { type: Date, default: null },

    },
    { timestamps: true }
);

export const Transaction = model("Transaction", TransactionSchema);
