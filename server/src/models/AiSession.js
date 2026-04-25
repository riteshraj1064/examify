import mongoose from "mongoose";
const { Schema, model } = mongoose;

const AiSessionSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },

    // Input
    question: { type: String, trim: true },
    imageUrl: { type: String, default: null },

    // AI parsed output
    subject: { type: String, default: "General" },
    topic: { type: String, default: "" },
    solution: {
        steps: [{ type: String }],
    },
    concept: { type: String, default: "" },
    examTips: [{ type: String }],
    hints: [{ type: String }],
    practiceQuestions: [{ type: String }],

    // Raw Gemini response (for debugging)
    rawResponse: { type: String, select: false },
}, { timestamps: true });

export const AiSession = model("AiSession", AiSessionSchema);
