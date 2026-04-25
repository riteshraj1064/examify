import mongoose from "mongoose";

const { Schema, model } = mongoose;

const LiveTestSchema = new Schema(
    {
        testSeries: { type: Schema.Types.ObjectId, ref: "TestSeries", required: true, index: true },
        title: { type: String, required: true },
        description: { type: String },
        scheduledStart: { type: Date, required: true, index: true }, // When test becomes available
        scheduledEnd: { type: Date, required: true }, // When test submission closes
        duration: { type: Number, required: true }, // in minutes
        totalQuestions: { type: Number, required: true },
        difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], required: true },
        isNegativeMarking: { type: Boolean, default: true },
        negativeMarking: { type: Number, default: 0 },
        isVisible: { type: Boolean, default: true }, // Can be hidden from users
        questions: [{ type: Schema.Types.ObjectId, ref: "Question" }],
        totalAttempts: { type: Number, default: 0 },
        maxParticipants: { type: Number, default: null }, // null = unlimited
        currentParticipants: { type: Number, default: 0 },
        leaderboardPublished: { type: Boolean, default: false },
        showLeaderboard: { type: Boolean, default: true },
    },
    { timestamps: true }
);

// Compound index for faster lookups by testSeries and scheduled times
LiveTestSchema.index({ testSeries: 1, scheduledStart: -1 });

export const LiveTest = model("LiveTest", LiveTestSchema);
