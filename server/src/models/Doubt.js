import mongoose from "mongoose";
const { Schema, model } = mongoose;

const DoubtSchema = new Schema({
    doubtId: { type: String, unique: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    question: { type: Schema.Types.ObjectId, ref: "Question", default: null, index: true },
    test: { type: Schema.Types.ObjectId, ref: "Test", default: null },

    title: { type: String, required: true, trim: true, maxlength: 300 },
    description: { type: String, required: true, trim: true },
    images: [{ type: String }],
    tags: [{ type: String, trim: true, lowercase: true }],

    views: { type: Number, default: 0 },
    upvotesCount: { type: Number, default: 0 },
    downvotesCount: { type: Number, default: 0 },
    answersCount: { type: Number, default: 0 },

    status: {
        type: String,
        enum: ["open", "resolved", "closed"],
        default: "open",
        index: true,
    },

    bestAnswer: { type: Schema.Types.ObjectId, ref: "Answer", default: null },
    isPinned: { type: Boolean, default: false },
}, { timestamps: true });

DoubtSchema.pre("save", async function () {
    if (!this.doubtId) {
        const count = await this.constructor.countDocuments();
        this.doubtId = `DBT-${String(count + 1).padStart(5, "0")}`;
    }
});

export const Doubt = model("Doubt", DoubtSchema);
