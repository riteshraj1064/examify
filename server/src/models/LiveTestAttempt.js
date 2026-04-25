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

const LiveTestAttemptSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        liveTest: { type: Schema.Types.ObjectId, ref: "LiveTest", required: true, index: true },
        status: { type: String, enum: ["IN_PROGRESS", "COMPLETED"], default: "IN_PROGRESS" },

        startTime: { type: Date, default: Date.now },
        endTime: { type: Date },
        submittedAt: { type: Date }, // When actually submitted

        answers: [AnswerSchema],

        // Final Results (calculated upon submit)
        score: { type: Number, default: 0 },
        totalCorrect: { type: Number, default: 0 },
        totalIncorrect: { type: Number, default: 0 },
        totalSkipped: { type: Number, default: 0 },
        accuracy: { type: Number, default: 0 }, // percentage
        rank: { type: Number, default: null }, // rank in leaderboard (updated after test window closes)
        userRank: { type: Number, default: null }, // percentile rank
    },
    { timestamps: true }
);

// Compound index to quickly find an active session and for leaderboard queries
LiveTestAttemptSchema.index({ user: 1, liveTest: 1, status: 1 });
LiveTestAttemptSchema.index({ liveTest: 1, status: 1, score: -1 }); // For leaderboard

export const LiveTestAttempt = model("LiveTestAttempt", LiveTestAttemptSchema);
