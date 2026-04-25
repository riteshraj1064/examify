import mongoose from "mongoose";
const { Schema, model } = mongoose;

const QuestionReportSchema = new Schema({
    question: { type: Schema.Types.ObjectId, ref: "Question", required: true },
    test: { type: Schema.Types.ObjectId, ref: "Test", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    issueType: {
        type: String,
        enum: ["wrong_answer", "typo", "duplicate", "missing_option", "other"],
        required: true
    },
    description: { type: String, trim: true },
    status: {
        type: String,
        enum: ["pending", "reviewing", "fixed", "rejected"],
        default: "pending",
        index: true
    }
}, { timestamps: true });

export const QuestionReport = model("QuestionReport", QuestionReportSchema);
