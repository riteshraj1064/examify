import mongoose from "mongoose";

const { Schema, model } = mongoose;

const QuestionSchema = new Schema(
    {
        questionType: { type: String, enum: ["MCQ", "NUMERIC", "SUBJECTIVE"], default: "MCQ" },
        questionText: {
            en: { type: String, required: true },
            hi: String,
        },
        options: [
            {
                key: String,
                text: { en: String, hi: String },
            },
        ],
        correctAnswer: String,
        explanation: { en: String, hi: String },
        subject: { type: String },
        topic: { type: String },             // e.g. "Trigonometry"
        difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"] },
        idealTime: { type: Number },         // expected seconds to solve (optional)
        marks: { type: Number, default: 1 },
        negativeMarks: { type: Number, default: 0 },
        tags: [String],
        usageCount: { type: Number, default: 0 },
    },
    { timestamps: true }
);

export const Question = model("Question", QuestionSchema);
