import mongoose from "mongoose";
const { Schema, model } = mongoose;

const MessageSchema = new Schema({
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
}, { _id: false });

const AiChatSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    mode: { type: String, enum: ["answer", "hint", "question"], required: true },
    topic: { type: String, default: "" },
    messages: [MessageSchema],
}, { timestamps: true });

export const AiChat = model("AiChat", AiChatSchema);
