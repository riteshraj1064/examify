import mongoose from "mongoose";
const { Schema, model } = mongoose;

const AnswerSchema = new Schema({
    answerId: { type: String, unique: true, index: true },
    doubt: { type: Schema.Types.ObjectId, ref: "Doubt", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },

    content: { type: String, required: true, trim: true },
    images: [{ type: String }],

    upvotesCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },

    isBestAnswer: { type: Boolean, default: false },
    isPinned: { type: Boolean, default: false },
    isOfficial: { type: Boolean, default: false }, // admin/mentor official answer
}, { timestamps: true });

AnswerSchema.pre("save", async function () {
    if (!this.answerId) {
        const count = await mongoose.model("Answer").countDocuments();
        this.answerId = `ANS-${String(count + 1).padStart(5, "0")}`;
    }
});

export const Answer = model("Answer", AnswerSchema);
