import mongoose from "mongoose";

const { Schema, model } = mongoose;

const AnswerSchema = new Schema(
    {
        question: { type: Schema.Types.ObjectId, ref: "Question", required: true },
        selectedOption: { type: String, default: null },
        timeSpent: { type: Number, default: 0 }, // in seconds
        status: {
            type: String,
            enum: ["NOT_VISITED", "NOT_ANSWERED", "ANSWERED", "MARKED_FOR_REVIEW", "ANSWERED_AND_MARKED_FOR_REVIEW"],
            default: "NOT_VISITED",
        },
    },
    { _id: false }
);

const TestAttemptSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        test: { type: Schema.Types.ObjectId, ref: "Test", required: true, index: true },
        status: { type: String, enum: ["IN_PROGRESS", "COMPLETED"], default: "IN_PROGRESS" },

        startTime: { type: Date, default: Date.now },
        endTime: { type: Date },

        answers: [AnswerSchema],

        // Final Results (calculated upon submit)
        score: { type: Number, default: 0 },
        totalCorrect: { type: Number, default: 0 },
        totalIncorrect: { type: Number, default: 0 },
        totalSkipped: { type: Number, default: 0 },
    },
    { timestamps: true }
);

// Compound index to quickly find an active session for a specific user and test
TestAttemptSchema.index({ user: 1, test: 1, status: 1 });

export const TestAttempt = model("TestAttempt", TestAttemptSchema);
