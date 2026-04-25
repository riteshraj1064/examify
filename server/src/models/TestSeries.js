import mongoose from "mongoose";

const { Schema, model } = mongoose;

const TestSeriesSchema = new Schema(
    {
        title: { type: String, required: true },
        slug: { type: String, unique: true },
        description: { type: String, required: true },
        category: { type: Schema.Types.ObjectId, ref: "Category", index: true, required: true },
        icon: { type: String, required: true },
        difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], required: true },
        estimatedHours: { type: Number, required: true },
        isPremium: { type: Boolean, required: true },
        totalTests: { type: Number, required: true },
    },
    { timestamps: true }
);

export const TestSeries = model("TestSeries", TestSeriesSchema);
