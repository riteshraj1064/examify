import mongoose from "mongoose";

const { Schema, model } = mongoose;

const DailyTestSchema = new Schema(
    {
        testSeries: { type: Schema.Types.ObjectId, ref: "TestSeries", required: true, index: true },
        date: { type: Date, required: true, index: true }, // Date in UTC (start of day)
        title: { type: String, required: true },
        description: { type: String },
        duration: { type: Number, required: true }, // in minutes
        totalQuestions: { type: Number, required: true },
        difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], required: true },
        isNegativeMarking: { type: Boolean, default: true },
        negativeMarking: { type: Number, default: 0 },
        questions: [{ type: Schema.Types.ObjectId, ref: "Question" }],
        attempts: { type: Number, default: 0 },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
);

// Unique constraint on date per series
DailyTestSchema.index({ testSeries: 1, date: 1 }, { unique: true });

export const DailyTest = model("DailyTest", DailyTestSchema);
