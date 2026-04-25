import mongoose from "mongoose";
const { Schema, model } = mongoose;

const TicketMessageSchema = new Schema({
    ticket: { type: Schema.Types.ObjectId, ref: "SupportTicket", required: true, index: true },
    senderType: { type: String, enum: ["user", "admin"], required: true },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    message: { type: String, required: true, trim: true },
    attachments: [{ url: String, publicId: String, name: String }],
}, { timestamps: true });

export const TicketMessage = model("TicketMessage", TicketMessageSchema);
