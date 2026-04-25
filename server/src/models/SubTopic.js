import mongoose from "mongoose";

const { Schema, model } = mongoose;

const SubTopicSchema = new Schema(
    {
        name: String,
        slug: String,
        topic: { type: Schema.Types.ObjectId, ref: "Topic", index: true },
    },
    { timestamps: true }
);

export const SubTopic = model("SubTopic", SubTopicSchema);
