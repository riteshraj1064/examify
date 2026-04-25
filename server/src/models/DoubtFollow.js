import mongoose from "mongoose";
const { Schema, model } = mongoose;

const DoubtFollowSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    doubt: { type: Schema.Types.ObjectId, ref: "Doubt", required: true },
}, { timestamps: true });

DoubtFollowSchema.index({ user: 1, doubt: 1 }, { unique: true });

export const DoubtFollow = model("DoubtFollow", DoubtFollowSchema);
