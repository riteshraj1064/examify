import mongoose from "mongoose";
const { Schema, model } = mongoose;

const FAQSchema = new Schema({
    question: { type: String, required: true, trim: true },
    answer: { type: String, required: true },
    category: {
        type: String,
        enum: ["general", "technical", "payment", "account", "exams"],
        default: "general"
    },
    views: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true, index: true },
}, { timestamps: true });

export const FAQ = model("FAQ", FAQSchema);
