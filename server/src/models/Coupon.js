import mongoose from "mongoose";

const { Schema, model } = mongoose;

const CouponSchema = new Schema(
    {
        code: { type: String, required: true, unique: true, index: true },
        discountType: { type: String, enum: ["PERCENTAGE", "FLAT"], required: true },
        discountValue: { type: Number, required: true }, // percentage amount OR flat amount
        expiresAt: { type: Date, required: true },
        maxUses: { type: Number, default: 100 },
        currentUses: { type: Number, default: 0 },
        isActive: { type: Boolean, default: true }
    },
    { timestamps: true }
);

export const Coupon = model("Coupon", CouponSchema);
