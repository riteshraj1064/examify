import mongoose from "mongoose";
const { Schema, model } = mongoose;

// One vote per user per answer — prevents duplicate upvotes
const DoubtVoteSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    answer: { type: Schema.Types.ObjectId, ref: "Answer", required: true },
    voteType: { type: String, enum: ["upvote"], default: "upvote" },
}, { timestamps: true });

DoubtVoteSchema.index({ user: 1, answer: 1 }, { unique: true });

export const DoubtVote = model("DoubtVote", DoubtVoteSchema);
