import mongoose from "mongoose";

const { Schema, model } = mongoose;

const TopicSchema = new Schema(
    {
        name: String,
        slug: String,
        subject: { type: Schema.Types.ObjectId, ref: "Subject", index: true },
        order: Number,
    },
    { timestamps: true }
);

export const Topic = model("Topic", TopicSchema);
