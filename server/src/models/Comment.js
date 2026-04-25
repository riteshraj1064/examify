import mongoose from "mongoose";
const { Schema, model } = mongoose;

const CommentSchema = new Schema({
    answer: { type: Schema.Types.ObjectId, ref: "Answer", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
}, { timestamps: true });

export const Comment = model("Comment", CommentSchema);
