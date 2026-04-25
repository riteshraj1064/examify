import mongoose from "mongoose";

const { Schema, model } = mongoose;

const TestSchema = new Schema(
    {
        title: { type: String, required: true },
        description: { type: String, required: true },
        testSeries: { type: Schema.Types.ObjectId, ref: "TestSeries", index: true, required: true },
        testCategory: { type: Schema.Types.ObjectId, ref: "TestCategory", required: true },
        subject: { type: Schema.Types.ObjectId, ref: "Subject" },
        duration: { type: Number, required: true },
        totalQuestions: { type: Number, required: true },
        difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], required: true },
        isNegativeMarking: { type: Boolean, default: true },
        negativeMarking: { type: Number, default: 0 },
        isFree: { type: Boolean, default: true },
        questions: [{ type: Schema.Types.ObjectId, ref: "Question" }],
        attempts: { type: Number, default: 0 },
    },
    { timestamps: true }
);

export const Test = model("Test", TestSchema);
